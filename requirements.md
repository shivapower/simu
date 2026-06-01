# Requirements

## Functional Requirements

### FR-1: Daemon Mode
- The simulator must run as a background daemon process
- Must start an IPC server on a configurable port (default: 19521)
- Must handle graceful shutdown on SIGINT and SIGTERM signals
- On SIGTERM, must save the current trace to `trace-sigterm.json` (relative to daemon working directory) before exiting
- On SIGINT, must shut down gracefully without auto-saving trace
- Must auto-select valid regions for connection-related states in autopilot mode

### FR-2: Client Mode
- Must provide CLI commands for daemon interaction
- Must communicate with daemon via TCP sockets using NDJSON protocol
- Must support connection to daemon on configurable host and port

### FR-3: State Machine
- Must support 7 VPN connection states:
  - Disconnected
  - Connecting
  - Connected
  - Interrupted
  - Reconnecting
  - DisconnectingToReconnect
  - Disconnecting
- Must allow transitions between any states
- Must track current region

### FR-4: Region Selection
- Must support 5 valid regions:
  - usa-new-york-1 (default)
  - germany-frankfurt-1
  - japan-tokyo-1
  - uk-london-1
  - singapore-1
- In autopilot mode, must auto-select a random valid region when transitioning to:
  - Connecting
  - Connected
  - Reconnecting
  - DisconnectingToReconnect
- Must preserve explicitly set regions via manual connect commands

### FR-5: CLI Commands

#### FR-5.1: status
- Must display current connection state
- Must display current region (or "N/A" if not connected)
- Must display current operating mode (autopilot/playback)
- Must display autonomous mode status

#### FR-5.2: connect [region]
- Must connect to specified region or resolve region as follows:
  - If region is specified: use that region
  - If not connected and no region specified: use default region (`usa-new-york-1`)
  - If already Connected and no region specified: keep current region (no-op for trace/monitor)
- Must validate region name
- Must return success/error message
- Must record to trace and notify monitor when:
  - State changes (e.g., Disconnected → Connected)
  - Already Connected and switching to a different region
- Must NOT record to trace or notify monitor when:
  - Already Connected and connecting to the same region
  - Already Connected with no region argument (effective region unchanged)

#### FR-5.3: disconnect
- Must disconnect from current region
- Must clear the active region when entering `Disconnected` (`currentRegion` becomes `null` for status, monitor, trace, and `get`)
- Must return success/error message
- Must record state change to trace and notify monitor when state actually changes

#### FR-5.4: get [connectionstate|region]
- Must support subcommands `connectionstate` (default) and `region`
- `get connectionstate` outputs the current state name only
- `get region` outputs the current region name, or **`N/A`** when `currentRegion` is `null` (e.g. after disconnect)

#### FR-5.5: monitor
- Must stream observable state changes as NDJSON (state changes and Connected region switches)
- Must exit gracefully on SIGINT (Ctrl+C)
- Must exit gracefully when daemon stops/socket closes
- Must flush all pending state changes before exit
- **No duplicate delivery**: For each observable change (`shouldEmitChange`), every active monitor connection MUST receive **at most one** `MonitorEvent` with the same semantic content (same `timestamp`, `state`, and `region`). Completely duplicate notifications for the same change MUST NOT be delivered to any monitor client.
- **Multi-subscriber semantics**: When multiple CLI clients run `monitor` concurrently, each client receives exactly one event per observable change (fan-out), not N copies per client where N is the number of subscribers.
- **Idempotent subscribe**: Sending `monitor` again on the same TCP connection MUST NOT add duplicate delivery paths; optional re-send of a single current-state snapshot is allowed.
- **Lifecycle**: When a monitor TCP connection closes, the server MUST stop writing to that socket and MUST NOT retain subscriptions that only existed for that connection.

### FR-6: IPC Protocol
- Must use Newline-Delimited JSON (NDJSON) format
- Each request must have a unique requestId
- Must support commands: status, connect, disconnect, monitor, save-trace, load-trace, get
- Must respond with status, message, and optional data

### FR-7: Operating Modes

#### FR-7.1: Autopilot Mode
- Must autonomously transition between states
- Must use probability-driven state selection
- Must use random dwell times within configured ranges
- Must be interruptible by manual connect/disconnect commands

#### FR-7.2: Playbook Mode
- Must deterministically replay state transitions from trace file
- Must preserve timing from original trace
- Must switch back to autopilot after playback completes
- CLI connect/disconnect during playback must interrupt playback, switch to autopilot, and record the CLI transition to trace (including Connected region switches)

### FR-8: Trace Management
- Must record observable state changes to trace files (see KI-7 for self-transition exclusion)
- Must record CLI connect/disconnect transitions via the state machine
- Must load trace files for playback
- Must validate trace file format
- Must save traces on SIGTERM to `trace-sigterm.json` in the daemon working directory

## Non-Functional Requirements

### NFR-1: Cross-Platform
- Must work on Linux, macOS, and Windows
- Must use platform-agnostic file paths (os.homedir)
- Must use IPv4 addresses (127.0.0.1) for IPC to avoid IPv6 issues
- Must handle signals correctly on both Unix and Windows

### NFR-2: Performance
- Test coverage must be 80%+
- Tests must run in parallel (3 threads)
- Tests must not exceed 1000 lines per file
- Must have no shared state between tests

### NFR-3: Reliability
- Tests must handle port conflicts gracefully
- Each test must use unique ports
- Must cleanup resources properly (servers, sockets, processes)
- Must pass both parallel and sequential test runs

### NFR-4: Configuration
- Must support environment variable override for IPC port (EXPRESSVPNCTL_PORT)
- Must read/write config files in platform-agnostic location (~/.expressvpnctl/)
- Client and daemon must use matching IPC port/host values for TCP communication (typically the same number in both files)
- **Daemon process configuration source**: The simulator **daemon process** (`simu` / `simu daemon`) MUST load runtime settings from **`simulator-daemon.json` only** for:
  - IPC server bind (`ipc.host`, `ipc.port`) — applied in `Daemon.start()` after `loadConfig()`
  - Simulation parameters (`simulation.transitions`, `simulation.probabilityTolerance`, etc.)
- The daemon MUST NOT use `simulator-client.json` for bind address or simulation parameters. `simu daemon` MUST NOT pass client-config IPC into the `Daemon` constructor.
- **CLI client configuration source**: Commands such as `status`, `connect`, `monitor` MUST read **`simulator-client.json`** for IPC **client** connection settings only.
- **Daemon IPC bind priority** (highest first): `EXPRESSVPNCTL_PORT` → explicit constructor `ipcPort`/`ipcHost` (tests) → `ipc` from loaded `simulator-daemon.json` → defaults (`127.0.0.1:19521`)
- **Configuration Separation Principle**:
  - Separate configs based on parameter ownership, not process type
  - **Daemon config** (`simulator-daemon.json`): IPC settings AND simulation parameters (transitions, probability tolerance, regions, defaultRegion)
  - **Client config** (`simulator-client.json`): IPC connection settings AND client options (`output.format`: `text` | `json`) ONLY
  - **CLI output**: Client commands MUST read `output.format` from `simulator-client.json` (default `text`). `json` emits machine-readable JSON on stdout for `status`, `get`, action commands, and `monitor`; invalid values fall back to `text`
  - Domain-model parameters (transitions, regions, etc.) belong in daemon config as source of truth
  - Client config must NOT duplicate simulation parameters - follows DRY principle
  - Missing config files are automatically created with default values
- Old `simulator.json` files are automatically migrated to new file names on first run
- Configuration loading supports both new and legacy formats for backward compatibility
- On client connection failure (`ECONNREFUSED`), CLI SHOULD hint that daemon may be down or daemon/client `ipc.port` may mismatch

### NFR-5: Error Handling
- Must validate all user inputs
- Must provide meaningful error messages
- Must handle network errors gracefully
- Must handle invalid regions with clear error messages

### NFR-6: Architecture Principles
Architectural and implementation choices MUST follow these priorities (in order when trade-offs arise):

1. **Minimalism (极简)**: Prefer the smallest structure that satisfies requirements—fewer moving parts, one clear responsibility per layer, no redundant observers, listeners, or config surfaces.
2. **Efficiency (高效)**: Avoid multiplicative work (e.g., O(N²) fan-out); one state-machine notification SHOULD drive at most one fan-out pass over monitor clients.
3. **High reliability (高可靠)**: Resource lifecycle MUST be explicit (subscribe on first need, unsubscribe on last disconnect); behavior MUST be testable with countable invariants (events per change per client).

Concrete implications for monitor (see `design.md` § Monitor Bridge):
- At most **one** state-machine observer for IPC monitor delivery.
- Fan-out to `monitorClients` happens only inside IPC Server, not via multiple state-machine subscriptions.

## Known Issues and Resolutions

### KI-1: Monitor state changes not printed before exit
- **Issue**: Pending state changes were lost when monitor exited via SIGINT or socket close
- **Root Cause**: Immediate socket destruction and process exit without flushing buffers
- **Resolution**: Implemented graceful shutdown with buffer flushing, handles both SIGINT and socket close events
- **Status**: RESOLVED

### KI-2: Connect doesn't select valid region in autopilot mode
- **Issue**: Daemon started with null region, autonomous transitions never set regions
- **Root Cause**: No auto-selection logic for connection-related states in autopilot mode
- **Resolution**: Added random region selection from VALID_REGIONS for Connecting, Connected, Reconnecting, and DisconnectingToReconnect states
- **Status**: RESOLVED

### KI-3: Config path inconsistency between daemon and CLI
- **Issue**: Daemon defaulted to `/tmp/simulator-config.json` while CLI used `~/.expressvpnctl/simulator.json`
- **Root Cause**: Hard-coded `/tmp` path in daemon constructor
- **Resolution**: Changed daemon default config path to use `path.join(os.homedir(), '.expressvpnctl', 'simulator-daemon.json')` for consistency
- **Status**: RESOLVED

### KI-4: Optional configuration files leading to unpredictable behavior
- **Issue**: Configuration files were optional, causing different behavior when missing vs present
- **Root Cause**: Daemon used hardcoded defaults when config file didn't exist
- **Resolution**: Implemented mandatory configuration with strict validation. Config files are automatically created on first run. Daemon uses `simulator-daemon.json`, CLI uses `simulator-client.json`. Old `simulator.json` files are automatically migrated.
- **Status**: RESOLVED

### KI-4: Dwell time selection uses wrong transition parameters
- **Issue**: State machine always used self-transition dwell time regardless of actual next state
- **Root Cause**: scheduleNextTransition() calculated dwell time before selecting next state, using transitionParams[this.currentState]
- **Resolution**: Select next state first, then use the dwell time parameters for the actual transition (current → next)
- **Status**: RESOLVED

### KI-6: Probability tolerance too strict
- **Issue**: 0.0001 tolerance was overly restrictive for practical use
- **Root Cause**: Hard-coded tolerance value
- **Resolution**: Changed probability tolerance from 0.0001 to 0.01 across all validation points (config, test helpers, GUI)
- **Status**: RESOLVED

### KI-7: Duplicate state notifications in monitor (semantic / emit filter)
- **Issue**: Monitor command showed duplicate state entries when probability-driven self-transitions occurred
- **Root Cause**: `transitionTo` method notified observers and recorded traces unconditionally, even for self-transitions (e.g., Disconnected → Disconnected)
- **Resolution**: `transitionTo` uses a `shouldEmitChange` predicate: emit to monitor and trace when state changes OR when Connected region changes. Matrix self-transitions (same state, same region) still execute with dwell times but produce no monitor/trace entries. Trace recording is centralized in `transitionTo` (not duplicated in timer callbacks).
- **Status**: RESOLVED
- **Note**: This addresses *whether* to emit, not *how many times* delivery occurs per client (see KI-10).

### KI-11: Daemon ignored simulator-daemon.json IPC settings
- **Issue**: Daemon bound IPC using CLI-injected client config or constructor defaults; `loadConfig()` did not apply `ipc` from daemon file
- **Root Cause**: `IPCServer` created in constructor before config load; configuration ownership not enforced in code paths
- **Resolution**: Defer `IPCServer` creation to `Daemon.start()` after `loadConfig()`; `ConfigurationManager.getDaemonIpc()`; `resolveIpcConfig()` priority chain; `simu daemon` uses `new Daemon()` without client IPC
- **Status**: RESOLVED

### Prevention (configuration / IPC — from KI-11)
- **Ownership rule**: Bind settings follow the process that listens; connect settings follow the process that dials—document in NFR-4 and review checklist.
- **Lifecycle rule**: Network listen/bind MUST happen after the authoritative config file is loaded, not in constructors with hardcoded defaults.
- **Test rule**: Tests that set `process.env.EXPRESSVPNCTL_PORT` MUST restore or delete it in `try/finally` or `afterEach`; daemon test suites SHOULD clear the variable in `beforeEach` to avoid parallel pollution.
- **Review rule**: Any new IPC entry point MUST state its config source and priority in `design.md` before merge.

### KI-10: Duplicate monitor delivery with multiple subscribers (topology)
- **Issue**: Each `monitor` request subscribes a new state-machine observer that broadcasts to all `monitorClients`, causing N² socket writes and N duplicate events per client per observable change
- **Root Cause**: No requirement/design invariant for subscription cardinality; tests asserted `subscribe` call count equals monitor request count
- **Resolution**: Scheme A (Monitor Bridge) in `src/ipc/index.ts`—single `monitorBridgeObserver`, `monitorClients` fan-out, `ensureMonitorBridge` / `teardownMonitorBridge` on last disconnect and server stop
- **Status**: RESOLVED

### KI-16: probabilityTolerance ignored during matrix validation
- **Issue**: `validateMatrix()` and `loadConfig()` always used hardcoded 0.01; editing `simulation.probabilityTolerance` in daemon config had no effect (code review High #9)
- **Root Cause**: `PROBABILITY_TOLERANCE` constant not updated from loaded config
- **Resolution**: `resolveProbabilityTolerance()` on load; instance field drives validation, load-time sum checks, and `saveDaemonConfig()`; `getProbabilityTolerance()` for tests
- **Status**: RESOLVED

### KI-15: Client output.format ignored by CLI
- **Issue**: `simulator-client.json` defined `output.format` (`text` | `json`) but CLI always used hardcoded human-readable output (code review High #8)
- **Root Cause**: Client config loader only returned IPC settings; handlers never consulted `output.format`
- **Resolution**: `resolveClientSettings()` loads format; `formatStatusOutput`, `formatGetOutput`, `formatCommandResultOutput`, `formatMonitorEventOutput` applied per command
- **Status**: RESOLVED

### KI-14: get region silent when region is null
- **Issue**: CLI `handleGet` used `subCommand === 'region' && data.region`, so disconnected users saw no output instead of `N/A` (code review High #7)
- **Root Cause**: Truthy check on `data.region` conflated “no region” with “do not print”
- **Resolution**: Always print for `get region` using `data.region ?? 'N/A'`
- **Status**: RESOLVED

### KI-13: Stale region after disconnect
- **Issue**: `transitionTo(Disconnected)` left `currentRegion` set; status/monitor/trace showed the previous VPN location while disconnected (code review High #6)
- **Root Cause**: Region updates only when explicitly passed or auto-selected for connection-related states; no invariant tying `Disconnected` to `null` region
- **Resolution**: `StateMachine.transitionTo()` sets `currentRegion = null` whenever target state is `Disconnected`
- **Status**: RESOLVED

### KI-12: Monitor observer leak (not unsubscribed on socket close)
- **Issue**: Legacy per-request monitor observers were not `unsubscribe`d when sockets closed, causing observer accumulation on long-running daemons (code review High #5)
- **Root Cause**: Monitor subscription lifecycle was tied to each `monitor` command instead of IPC server ownership of a single bridge observer
- **Resolution**: Same Monitor Bridge (Scheme A) as KI-10—invariant I2/I3: at most one IPC-owned observer; `teardownMonitorBridge()` when `monitorClients` is empty or on `IPCServer.stop()`
- **Status**: RESOLVED

### KI-9: CLI connect/disconnect not recorded in trace
- **Issue**: Manual connect/disconnect via IPC did not appear in saved traces
- **Root Cause**: Trace recording only occurred in autopilot/playback timer callbacks, not in `transitionTo()` used by IPC handlers
- **Resolution**: Centralized trace recording in `transitionTo()` with the same `shouldEmitChange` logic used for monitor notifications. Updated IPC connect region resolution when already Connected (no region argument → current region).
- **Status**: RESOLVED

### KI-8: Configuration file parameter redundancy
- **Issue**: CLI and daemon config files contained identical duplicate parameters (transitions, regions, defaultRegion, probabilityTolerance) when only IPC settings needed to be separated
- **Root Cause**: Configuration separation was implemented mechanically without considering parameter ownership, violating DRY principle
- **Resolution**: Simplified client configuration to only contain IPC settings and client options. Daemon configuration retained simulation parameters as the source of truth. Added Configuration Separation Principle to documentation.
- **Status**: RESOLVED