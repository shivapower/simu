# Design Document

## System Architecture

### Overview
The simulator uses a client-server architecture with IPC communication:

```
┌─────────────────┐     IPC (TCP)     ┌────────────────────┐
│   CLI Client    │◄─────────────────►│ Simulator Process  │
│                 │   NDJSON Protocol │   (Daemon)         │
└─────────────────┘                    └────────────────────┘
                                                │
                                                ▼
                                       ┌────────────────────┐
                                       │    IPC Server      │
                                       │  (TCP: 127.0.0.1)  │
                                       └────────────────────┘
                                                │
                       ┌─────────────────────────┴─────────────────────────┐
                       ▼                                                   ▼
              ┌─────────────────┐                                ┌─────────────────┐
              │  State Machine  │                                │  Trace Manager  │
              │  (7 states)     │                                └─────────────────┘
              └─────────────────┘
                       │
                       ▼
              ┌─────────────────┐
              │ Transition      │
              │ Engine          │
              └─────────────────┘
```

## Architecture Principles (NFR-6)

All design decisions MUST prefer, in order:

| Principle | Meaning | Monitor example |
|-----------|---------|-----------------|
| **Minimalism** | Fewest components that meet requirements | One `monitorBridgeObserver`, not one per TCP connection |
| **Efficiency** | No multiplicative work per event | One `onStateChange` → one loop over `monitorClients` (O(N) writes, not O(N²)) |
| **High reliability** | Explicit lifecycle, testable invariants | Subscribe when first monitor client attaches; unsubscribe when set becomes empty |

When multiple designs satisfy FRs, **Scheme A (single bridge observer)** is the chosen monitor architecture (see § Monitor Bridge below).

## Component Design

### 1. CLI Client (`src/cli/index.ts`)

**Responsibilities:**
- Parse command-line arguments
- Connect to daemon via IPC client
- Handle user commands (status, connect, disconnect, monitor)
- Display results to user

**Key Methods:**
- `handleCommand(command: string)`: Parse and execute commands
- `handleStatus(ipcClient)`: Query and display status
- `handleConnect(ipcClient, args)`: Connect to region
- `handleDisconnect(ipcClient)`: Disconnect
- `handleMonitor(ipcClient, args)`: Monitor state changes with graceful shutdown

**Design Decisions:**
- Graceful shutdown: Waits 100ms for in-flight events, disconnects with buffer flush, flushes stdout before exit
- Handles both SIGINT and socket close events for monitor command

### 2. IPC Module (`src/ipc/index.ts`)

**Responsibilities:**
- Server-side: Handle incoming requests, dispatch to state machine
- Client-side: Send requests, receive responses, subscribe to events
- Use TCP sockets with NDJSON protocol

**Protocol:**
- Request format: `{"requestId":"...","command":"...","region":"..."}`
- Response format: `{"status":"ok|error","message":"...","requestId":"..."}`
- Monitor events: `{"timestamp":"...","state":"...","region":"..."}`

**Design Decisions:**
- Use `socket.end()` instead of `socket.destroy()` for graceful disconnect (flushes buffers)
- Emit 'close' event when socket closes for client notification
- Client provides `onClose()` method for subscription to close events
- Connect region resolution in `handleConnect`:
  - Explicit `region` in request → use it
  - Already Connected and no region → use current region
  - Otherwise → `usa-new-york-1` (default)

#### Monitor Bridge (Scheme A — selected)

**Problems (KI-10, KI-12):** Per-request `stateMachine.subscribe()` with broadcast to all `monitorClients` causes duplicate delivery and O(N²) writes; legacy design also leaked observers when sockets closed without `unsubscribe`.

**Chosen design:** Single bridge observer + client registry (minimal, efficient, reliable).

```
StateMachine
    │ shouldEmitChange → one onStateChange
    ▼
monitorBridgeObserver (at most 1 subscribed)
    │ fanOutMonitorEvent (one pass)
    ▼
monitorClients: Set<Socket>  ──► each socket: ≤1 write per observable change
```

**Invariants:**

| ID | Invariant |
|----|-----------|
| I1 | Per observable change, each active monitor socket receives **at most one** `MonitorEvent` with identical `{timestamp, state, region}` |
| I2 | `stateMachine.observers` contains **at most one** observer owned by IPC Server for monitor |
| I3 | Last socket removed from `monitorClients` → `unsubscribe(monitorBridgeObserver)` |
| I4 | Re-`monitor` on same socket does not add another bridge subscription |

**Structures (conceptual):**

- `monitorClients: Set<net.Socket>` — delivery targets
- `monitorBridgeObserver: IStateObserver | null` — sole listener; builds `MonitorEvent` and iterates `monitorClients` once

**`handleMonitor` flow:**

1. If `socket` provided: add to `monitorClients` (Set dedupes); send one initial-state snapshot to that socket only
2. `ensureMonitorBridge()` — if bridge not subscribed, `subscribe(monitorBridgeObserver)` once
3. Do **not** create per-request observers

**Lifecycle:**

| Event | Action |
|-------|--------|
| First socket in Set | `ensureMonitorBridge()` |
| Socket `close` / write failure | `monitorClients.delete(socket)`; if empty → `teardownMonitorBridge()` |
| `IPCServer.stop()` | `end()` all monitor sockets; `teardownMonitorBridge()` |

**Rejected alternatives:**

- **Scheme B** (N observers, each writes one socket): O(N) state-machine callbacks; more objects and unsubscribe bookkeeping — violates minimalism
- **Scheme C** (client-side dedup): hides server waste; violates efficiency and reliability

Full rationale and test plan: `docs/MONITOR_FANOUT_DESIGN.md`.

### 3. State Machine (`src/state-machine/index.ts`)

**Responsibilities:**
- Manage VPN connection states
- Handle state transitions
- Notify observers of changes
- Support two operating modes: Autopilot and Playbook

**States:**
```
Disconnected → Connecting → Connected
     ↑              ↓            ↓
     └── Reconnecting ←──── Interrupted
                    ↓
          DisconnectingToReconnect
                    ↓
              Disconnecting
```

**Design Decisions:**
- Observer pattern: Components subscribe to state changes
- Auto-region selection: When transitioning to connection-related states without explicit region, randomly select from VALID_REGIONS
- States that auto-select region: Connecting, Connected, Reconnecting, DisconnectingToReconnect
- Observable changes (`shouldEmitChange`): Notify monitor and record trace when state changes OR when already Connected and region changes to a different value
- Self-transitions don't notify observers or record to trace: When transitioning to the same state with unchanged region (e.g., Disconnected → Disconnected), no notification or trace recording occurs. The state machine still executes the transition and observes dwell times, but from user/trace perspective, nothing changes.
- Trace recording is centralized in `transitionTo()`; autopilot and playback timer callbacks call `transitionTo()` only (no duplicate recording)

**Region Selection Logic:**
```typescript
if (region !== undefined) {
  this.currentRegion = region;
} else if (
  this.currentRegion === null &&
  (state === ConnectionState.Connecting ||
   state === ConnectionState.Connected ||
   state === ConnectionState.Reconnecting ||
   state === ConnectionState.DisconnectingToReconnect)
) {
  this.currentRegion = this.selectRandomRegion();
}
```

**Observable Change Logic:**
```typescript
const stateChanged = previousState !== state;
const regionChanged = previousRegion !== this.currentRegion;
const connectedRegionSwitch =
  previousState === ConnectionState.Connected &&
  state === ConnectionState.Connected &&
  regionChanged;
const shouldEmitChange = stateChanged || connectedRegionSwitch;

if (shouldEmitChange) {
  // Notify observers (monitor) and traceRecorder with shared timestamp
}
```

### 4. Daemon (`src/daemon/index.ts`)

**Responsibilities:**
- Initialize components (State Machine, IPC Server, Trace Manager, Config Manager)
- Start IPC server
- Handle signals (SIGINT, SIGTERM)
- Graceful shutdown

**Lifecycle:**
1. Create StateMachine instance
2. Set transition matrix from config
3. Connect trace recorder to TraceManager
4. Create IPC server
5. Start IPC server
6. Start state machine in autopilot mode
7. Wait for signals
8. On SIGINT: stop state machine, stop IPC server, exit (no auto-save)
9. On SIGTERM: save trace to `trace-sigterm.json`, then stop and exit

### 5. Trace Manager (`src/trace/index.ts`)

**Responsibilities:**
- Record state transitions
- Save traces to files
- Load traces from files
- Validate trace format

**Trace Format:**
```json
{
  "version": "1.0",
  "metadata": {
    "created": "ISO-8601 timestamp",
    "mode": "autopilot|playback"
  },
  "entries": [
    {
      "timestamp": "ISO-8601 timestamp",
      "state": "ConnectionState",
      "region": "string|null"
    }
  ]
}
```

## Data Flow

### Status Command Flow
```
User: simu status
    ↓
CLI Client: Parse command
    ↓
IPC Client: Send {"requestId":"...","command":"status"}
    ↓
IPC Server: Receive request, query State Machine
    ↓
State Machine: Return current state and region
    ↓
IPC Server: Send {"status":"ok","data":{...}}
    ↓
IPC Client: Receive response
    ↓
CLI Client: Display formatted output
```

### Monitor Command Flow
```
User: simu monitor
    ↓
CLI Client: Parse command, subscribe to events (local callbacks)
    ↓
IPC Client: Send {"requestId":"...","command":"monitor"}
    ↓
IPC Server: Add socket to monitorClients; ensureMonitorBridge() (subscribe once if needed)
    ↓
IPC Server: Send one initial-state snapshot to requesting socket
    ↓
State Machine: On shouldEmitChange, notify monitorBridgeObserver once
    ↓
IPC Server: fanOutMonitorEvent — one NDJSON line per active monitor socket
    ↓
IPC Client: Receive event, invoke callback
    ↓
CLI Client: Display JSON line
    ↓
[Repeat for each observable change — exactly one line per change per client]
    ↓
User: Ctrl+C (SIGINT) OR daemon stops OR socket closes
    ↓
CLI Client: Graceful shutdown (wait, unsubscribe local callbacks, disconnect with flush, exit)
    ↓
IPC Server: On socket close — remove from monitorClients; teardownMonitorBridge() if empty
```

### Connect Command Flow
```
User: simu connect germany-frankfurt-1
    ↓
CLI Client: Parse command with region
    ↓
IPC Client: Send {"requestId":"...","command":"connect","region":"germany-frankfurt-1"}
    ↓
IPC Server: Resolve region, validate, stop autonomous transitions
    ↓
State Machine: transitionTo(Connected, region) — records trace if shouldEmitChange
    ↓
State Machine: startAutopilot() — resume autonomous loop
    ↓
IPC Server: Send {"status":"ok","message":"Connected to germany-frankfurt-1"}
    ↓
CLI Client: Display message
```

**Connect region resolution:**
| Current state | Request region | Effective region | Trace/monitor |
|---------------|----------------|------------------|---------------|
| Disconnected | (none) | usa-new-york-1 | Yes (state change) |
| Disconnected | germany-frankfurt-1 | germany-frankfurt-1 | Yes |
| Connected (germany) | japan-tokyo-1 | japan-tokyo-1 | Yes (region switch) |
| Connected (germany) | germany-frankfurt-1 | germany-frankfurt-1 | No (same region) |
| Connected (germany) | (none) | germany (current) | No |

## Configuration

### Configuration Separation Principle
Configuration files are separated based on **parameter ownership**, not process type:

**Daemon Config** (`simulator-daemon.json`):
- IPC settings (port, host) - for server binding
- Simulation parameters (transitions, probabilityTolerance, regions, defaultRegion)
- Source of truth for domain model

**Client Config** (`simulator-client.json`):
- IPC connection settings (port, host) - for connecting to daemon
- Client options (output.format) only
- Must NOT duplicate simulation parameters (DRY principle)

### Daemon IPC bind (implemented — KI-11)

The **daemon process reads only `simulator-daemon.json`** for bind settings and simulation data. It does not read `simulator-client.json`.

`Daemon.start()` order:

1. `loadConfig()` → updates transition matrix and `ConfigurationManager.getDaemonIpc()`
2. `resolveIpcConfig()` → merge sources below
3. Create `IPCServer` and `listen`

| Priority | Source | Use case |
|----------|--------|----------|
| 1 | `EXPRESSVPNCTL_PORT` | Operator override (both daemon and CLI clients should use same env when set) |
| 2 | Constructor `ipcPort` / `ipcHost` | Unit/integration tests (unique ports) |
| 3 | `simulator-daemon.json` → `ipc` | Production / local dev |
| 4 | Default `127.0.0.1:19521` | Fallback |

`simu daemon` (CLI): `new Daemon()` with no client IPC injection; startup message uses actual `getServerInfo()` after bind.

CLI commands (`status`, `connect`, …): read `simulator-client.json` for outbound connection only. On `ECONNREFUSED`, stderr hints port mismatch between daemon and client configs.

### IPC Configuration
- Default host: `127.0.0.1` (IPv4 for cross-platform compatibility)
- Default port: `19521`
- Override: `EXPRESSVPNCTL_PORT` environment variable (highest priority for **daemon bind**; clients should use the same value to connect)

### File Locations
- **Daemon config**: `~/.expressvpnctl/simulator-daemon.json` (mandatory, auto-created)
- **Client config**: `~/.expressvpnctl/simulator-client.json` (mandatory, auto-created)
- **Legacy migration**: Old `~/.expressvpnctl/simulator.json` files are migrated to new files on first run

### Config File Structure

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

### Configuration Separation Principle
- Daemon config contains simulation parameters (transition matrix, probability tolerance)
- Client config contains only IPC connection settings
- Regions are code-defined (VALID_REGIONS in state-machine), not persisted in config files
- This eliminates redundancy and allows independent configuration management

### Configuration Loading Priority
1. Environment variable `EXPRESSVPNCTL_PORT` (user override)
2. Config file (daemon/client specific)
3. Hardcoded defaults (used only when config file is being created)

### Valid Regions
```typescript
VALID_REGIONS = [
  'usa-new-york-1',      // Default
  'germany-frankfurt-1',
  'japan-tokyo-1',
  'uk-london-1',
  'singapore-1'
]
```

## Error Handling

### Connection Errors
- ECONNREFUSED: Daemon not running
- EADDRINUSE: Port already in use (for multiple instances, use different ports)

### Validation Errors
- Invalid region: Return error with message "Invalid region: {region}"
- Invalid command: Return error with usage information

### Signal Handling
- SIGINT: Graceful shutdown without auto-saving trace, exit code 0
- SIGTERM: Save current trace to `trace-sigterm.json` (daemon working directory), then graceful shutdown, exit code 0. Save failures are logged to stderr; shutdown still proceeds with exit code 0.

## Testing Strategy

### Unit Tests
- Test individual methods in isolation
- Mock dependencies (IPC client, State Machine)

### Integration Tests
- Test IPC client-server communication
- Test CLI commands through full flow

### Property Tests
- Use fast-check to test invariants
- Test state transition properties
- Test probability distributions

### Test Isolation
- Each test uses unique port
- Cleanup resources in afterEach
- No shared state between tests

## Known Issues and Solutions

### Issue 1: Monitor state changes not printed before exit
**Problem:** When monitor exits via SIGINT or socket close, pending state changes were lost.

**Root Cause:**
- SIGINT handler called `socket.destroy()` immediately
- No buffer flushing before process exit
- No handling of socket close event

**Solution:**
- Add `gracefulShutdown()` function that:
  1. Waits 100ms for in-flight events
  2. Unsubscribes from monitor events
  3. Calls `disconnect()` which uses `socket.end()` instead of `destroy()`
  4. Flushes stdout before exit
- Handle both SIGINT and socket close events

### Issue 2: Connect doesn't select valid region in autopilot mode
**Problem:** Daemon started with `currentRegion = null`, autonomous transitions never set regions.

**Root Cause:**
- No auto-selection logic in `transitionTo()` method
- Only manual connect commands set regions

**Solution:**
- Add `selectRandomRegion()` helper method
- Modify `transitionTo()` to auto-select region for connection-related states:
  - Connecting
  - Connected
  - Reconnecting
  - DisconnectingToReconnect
- Preserve explicitly set regions from manual connect commands

### Issue 3: Config path inconsistency
**Problem:** Daemon defaulted to `/tmp/simulator-config.json` (non-persistent) while CLI used `~/.expressvpnctl/simulator.json`.

**Root Cause:** Hard-coded `/tmp` path in daemon constructor.

**Solution:** Changed daemon default to use `path.join(os.homedir(), '.expressvpnctl', 'simulator.json')`.

### Issue 4: Dwell time selection bug
**Problem:** State machine always used self-transition dwell time (e.g., Disconnected→Disconnected) regardless of actual next state.

**Root Cause:** `scheduleNextTransition()` calculated dwell time before selecting next state.

**Solution:** Select next state first, then use dwell time parameters for the actual transition (current→next).

### Issue 5: Probability tolerance too strict
**Problem:** 0.0001 tolerance was overly restrictive for practical configuration.

**Root Cause:** Hard-coded tolerance value.

**Solution:** Changed tolerance from 0.0001 to 0.01 across config validation, test helpers, and GUI.

### Issue 6: Duplicate state notifications in monitor (semantic)
**Problem:** Monitor command showed duplicate state entries when probability-driven self-transitions occurred.

**Root Cause:** `transitionTo()` method notified observers and recorded traces unconditionally, even for self-transitions (e.g., Disconnected → Disconnected). Probability matrices often include high self-transition probabilities (e.g., 0.7-0.85), causing many duplicate notifications.

**Solution:**
- `transitionTo()` uses `shouldEmitChange` (state change OR Connected region switch) before notifying observers and recording trace
- Autopilot and playback timer callbacks call `transitionTo()` only; duplicate recording removed from callbacks
- Self-transitions still occur with configured dwell times, but don't produce visible notifications or trace entries
- From user perspective, only meaningful state/region changes are shown/recorded

**Scope:** Emit filtering only. Does not fix per-client duplicate delivery or observer leaks (Issue 8 / KI-10, KI-12)—see Monitor Bridge.

### Issue 9: Daemon ignored simulator-daemon.json IPC (KI-11) — RESOLVED

**Problem:** Daemon listened on ports from CLI client config or defaults; editing `simulator-daemon.json` `ipc` had no effect.

**Solution:** Load daemon file before creating `IPCServer`; `getDaemonIpc()`; documented priority chain; tests for file-driven port; env isolation in daemon tests.

**Prevention:** See `requirements.md` KI-11 Prevention block (ownership, load-before-bind, env test hygiene, review checklist).

### Issue 13: probabilityTolerance ignored (KI-16) — RESOLVED
**Problem:** Matrix validation always used ±0.01 regardless of daemon config.

**Solution:** Load `simulation.probabilityTolerance` in `loadConfig`; use for `validateMatrix`, load validation, and save.

### Issue 12: Client output.format unused (KI-15) — RESOLVED
**Problem:** `simulator-client.json` `output.format` had no effect on CLI stdout.

**Solution:** CLI resolves `text` | `json` from client config; all client command output paths use shared formatters.

### Issue 11: get region silent when disconnected (KI-14) — RESOLVED
**Problem:** CLI skipped output when `get region` returned `region: null`.

**Solution:** CLI always prints `data.region ?? 'N/A'` for the `region` subcommand.

### Issue 10: Stale region after disconnect (KI-13) — RESOLVED
**Problem:** Disconnect transitioned to `Disconnected` but kept the last VPN region in `currentRegion`, violating FR-5.1.

**Solution:** `transitionTo()` clears `currentRegion` when entering `Disconnected`; IPC/autopilot/playback all use the same path.

### Issue 8: Duplicate monitor delivery and observer leak (KI-10, KI-12) — RESOLVED
**Problem:** Each `monitor` command called `stateMachine.subscribe()` with an observer that wrote to every socket in `monitorClients` (N² duplicates). Sockets that closed without `unsubscribe` leaked observers (High #5).

**Root Cause:** Missing FR/design invariants on subscription cardinality and teardown; tests treated multiple `subscribe` calls as correct.

**Solution (Scheme A — implemented):**
- Single `monitorBridgeObserver` on state machine
- `monitorClients: Set<Socket>` for fan-out
- `ensureMonitorBridge()` / `teardownMonitorBridge()` when Set empty or on `IPCServer.stop()`
- See § Monitor Bridge and `docs/MONITOR_FANOUT_DESIGN.md`

### Issue 7: CLI connect/disconnect not recorded in trace
**Problem:** IPC connect/disconnect called `transitionTo()` but trace was only recorded in timer callbacks.

**Solution:**
- Centralized trace recording in `transitionTo()` alongside observer notifications
- IPC `handleConnect` resolves region correctly when already Connected (no argument → current region)