# Claude Code Guidelines for simu Project

## Architecture

Client-server architecture with IPC:
```
CLI_Client (simu <command>) ──IPC (TCP)──► Simulator_Process (simu daemon)
                                                   │
                                                   ▼
                                           State Machine (7 states)
```

**Key Components:**
- **CLI_Client**: Thin client for `connect|disconnect|status|get|monitor|save-trace|load-trace`
- **Simulator_Process**: Background process with state machine
- **IPC Server**: TCP socket server (port 19521 default); **Monitor Bridge** (Scheme A)—one `monitorBridgeObserver` fan-out to `monitorClients` (see below)
- **State Machine**: Autopilot (`autopilot`) and Playbook/trace replay (`playback` in code and `simu status`; docs may say “Playbook”)
- **Region Selection**: Auto-selects valid regions for connection-related states in autopilot mode
- **Self-Transition Handling**: Matrix self-transitions (same state, unchanged region) don't notify observers or record to trace, but still execute with dwell times
- **Connected Region Switch**: When already Connected and switching to a different region, both monitor and trace record the change (state stays Connected, region updates)
- **Trace Recording**: Centralized in `transitionTo()` via `shouldEmitChange` (state change OR Connected region switch). CLI connect/disconnect, autopilot, and playback all use this path.
- **Signal Handling**: SIGINT = graceful shutdown only; SIGTERM = save `trace-sigterm.json` then shutdown

**Architecture Principles (NFR-6):** Prefer minimalism, efficiency, and high reliability—in that order when trade-offs arise. Example: monitor uses at most one state-machine observer and O(N) socket writes per observable change, not per-request observers with O(N²) fan-out.

**Configuration:**
- **Daemon Config**: `~/.expressvpnctl/simulator-daemon.json` (mandatory, auto-created)
  - Contains IPC settings and simulation parameters (transition matrix, probability tolerance, regions)
  - Source of truth for simulation domain model
- **CLI Config**: `~/.expressvpnctl/simulator-client.json` (mandatory, auto-created)
  - Contains IPC connection settings and `output.format` (`text` | `json`; CLI reads via `resolveClientSettings`)
  - Does NOT duplicate simulation parameters - follows DRY principle
- **Daemon process** reads **`simulator-daemon.json` only** (IPC bind + simulation). **`simu daemon` does not read client config.**
- **CLI client commands** read **`simulator-client.json`** for connection target only
- Both files must use the same `ipc.port` (and host) for communication; `EXPRESSVPNCTL_PORT` overrides bind port for daemon (highest priority) and should match on clients when set
- Daemon IPC bind priority: env → constructor override (tests) → daemon file `ipc` → default
- `IPCServer` is created in `Daemon.start()` after `loadConfig()`, not in the constructor
- Legacy `simulator.json` files are automatically migrated to new file names on first run

**Configuration Structures:**

```json
// simulator-daemon.json
{
  "version": "1.0",
  "ipc": {
    "port": 19521,
    "host": "127.0.0.1"
  },
  "simulation": {
    "transitions": { /* 7x7 state transition matrix */ },
    "probabilityTolerance": 0.01
  }
}

// simulator-client.json
{
  "version": "1.0",
  "ipc": {
    "port": 19521,
    "host": "127.0.0.1"
  },
  "output": {
    "format": "text"
  }
}
```

**Binary:** `simu` (defined in `package.json` `bin` field).

**Probability Tolerance:** Default `0.01` in `simulator-daemon.json` (`simulation.probabilityTolerance`); loaded by `ConfigurationManager` and used for matrix sum validation (allows slight deviations from 1.0 per state)

**Self-Transition and Observable Change Behavior:**
- Probability matrices may include self-transitions (e.g., Disconnected→Disconnected with 0.7 probability)
- These simulate dwell time but don't trigger observer notifications or trace recording
- Observable changes use `shouldEmitChange`: state change OR Connected→Connected with different region
- Already Connected + same region connect, or Connected + no region argument (keeps current region): no monitor/trace entry
- Tests using default probability matrices should account for self-transitions (use deterministic matrices when expecting notifications)

## Testing Principles

### File Size & Organization
- **Max 1000 lines per test file** - Aim for 100-500 lines
- **Single responsibility** - One module per file
- **Separate property tests** - Property tests (fast-check) in dedicated files
- **Module-based** - Organize by module, not test type

### Naming Conventions
- `{module}-core.test.ts` - Unit tests
- `{module}-property.test.ts` - Property tests
- `{mode}-mode.test.ts` - Mode-specific tests
- `test-helpers.ts` - Shared utilities

### Parallel Execution
- Tests run in parallel (3 threads) by default
- **Critical:** No shared state between tests
- Use `afterEach` for cleanup
- Limit property test iterations: 3-10 for CI, 20-50 for local
- **Critical:** Clear `process.env.EXPRESSVPNCTL_PORT` in `beforeEach` for daemon tests (or restore in `finally`)—parallel suites can otherwise leak invalid env values (see KI-11 prevention)

### Platform Considerations
- Use `127.0.0.1` instead of `localhost` (IPv6 issues on Windows)
- Use `os.homedir()` for config paths
- Test signal handling separately for Unix vs Windows

## IPC Protocol

**Newline-delimited JSON (NDJSON):**
```json
{"requestId":"123","command":"connect","region":"germany-frankfurt-1"}
{"status":"ok","message":"Connected","requestId":"123"}
```

**Monitor streams observable changes** until connection closes. Exits gracefully on SIGINT or socket close, flushing all pending events. Includes state changes and Connected region switches; excludes matrix self-transitions (same state, unchanged region).

**Monitor delivery (IPC Server — Scheme A):**
- Single `monitorBridgeObserver` subscribed to the state machine when the first monitor client attaches; `unsubscribe` when the last client disconnects or server stops
- `monitorClients: Set<Socket>` — each active monitor TCP connection; one NDJSON line per observable change per socket (no duplicate delivery of identical `{timestamp, state, region}`)
- Re-sending `monitor` on the same connection is idempotent (does not add another bridge subscription); server may send one extra current-state snapshot
- Do **not** call `stateMachine.subscribe()` per `monitor` request — that caused KI-10 (N² duplicates) and KI-12 (observer leak)
- Implementation: `ensureMonitorBridge()` / `teardownMonitorBridge()` / `fanOutMonitorEvent()` in `src/ipc/index.ts`; see `design.md` § Monitor Bridge, `docs/MONITOR_FANOUT_DESIGN.md`

**`get` command:** IPC `get` with `args: ["connectionstate"]` or `["region"]`; CLI prints one line for scripting (default subcommand `connectionstate`). Not the same as `status` (multi-line summary).

**Playbook vs `playback`:** User/docs term *Playbook*; `OperatingMode`, IPC, and `simu status` use `playback` only.

## Test Checklist
- [ ] Files under 1000 lines
- [ ] Property tests in dedicated files
- [ ] No shared state
- [ ] Proper cleanup in afterEach
- [ ] All tests pass

## Test Isolation & Cleanup (CRITICAL)

### Port-Based Isolation
- Each test MUST use a unique port to avoid `EADDRINUSE` conflicts during both parallel and sequential runs
- Use port ranges or incremental port assignment (e.g., base port + test index)
- Verify the port is free before starting a server in tests
- Port conflicts are the most common failure mode when tests run in parallel (3 threads by default)

### Process Cleanup
- ALWAYS stop servers and destroy connections in `afterEach`
- Use try/finally or afterEach to guarantee cleanup even on test failure
- Kill daemon processes explicitly — never rely on GC or test teardown to free ports
- After each test file, no lingering processes should hold IPC ports

### State Isolation
- Tests MUST NOT depend on execution order
- Each test creates its own StateMachine, IPC server, and client instances
- Do not share config objects or socket connections across tests
- Reset all mocks and timers between tests

### Sequential vs Parallel Safety
- Tests must pass both in parallel (`vitest run`) and sequential (`--single-thread`) modes
- If a test passes in isolation but fails in the full suite, a port leak or shared state is the cause
- Run the full suite (`npm test`) before considering work done — never rely on single-file test runs

## Implementation Notes

### Symlink-Safe Entry Point
When a package is globally linked (`npm link`), `process.argv[1]` is the symlink path while `import.meta.url` resolves to the real file. Use `realpathSync` for the entry-point check:
```typescript
import { realpathSync } from 'fs';
import { fileURLToPath } from 'url';

if (realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main();
}
```

### ES Module `__dirname`
This project uses `"type": "module"`. `__dirname` is not available in ES modules. Use:
```typescript
import { fileURLToPath } from 'url';
import * as path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
```

### GUI Static Files
The build step (`tsc && node scripts/create-package-json.js`) copies `index.html`, `app.js`, and `styles.css` from `src/gui/` to `dist/gui/`. When adding new GUI assets, update `guiStaticFiles` in `scripts/create-package-json.js`.

### Configuration Management
- **Configuration Separation Principle**: Separate configs based on parameter ownership, not process type
  - Daemon owns simulation parameters (transitions, regions, defaultRegion, probabilityTolerance)
  - Client owns connection settings (ipc.port, ipc.host) and client options (output.format)
  - Never duplicate domain-model parameters across configs - violates DRY principle
- Separate configuration interfaces for Daemon (`DaemonConfig`) and Client (`ClientConfig`)
- Legacy `SimulatorConfig` interface retained for backward compatibility
- ConfigurationManager supports both new and legacy config formats during load