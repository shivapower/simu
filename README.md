# simu - VPN State Machine Simulator

A VPN state machine simulator with two operating modes: Autopilot (probability-driven autonomous transitions) and Playbook (deterministic trace replay; shown as `playback` in CLI/status).

## Features

- **Two Operating Modes**: Autopilot (probability-driven) and Playbook / trace replay (`playback` in API and `simu status`)
- **Script-friendly `get`**: Query a single field (`connectionstate` or `region`) for automation
- **7 VPN States**: Disconnected, Connecting, Connected, Interrupted, Reconnecting, DisconnectingToReconnect, Disconnecting
- **CLI Command Interface**: Control simulator via command-line commands
- **Cross-Platform IPC**: Works on Linux, macOS, and Windows
- **Configuration GUI**: Web-based interface for managing transition parameters
- **Trace Recording/Replay**: Save and replay state transition sequences

## Installation

```bash
npm install
npm run build
```

## Usage

### Client-Server Architecture

The simulator uses a client-server architecture with two modes:

1. **Daemon Mode** (Server): Runs the simulator as a background process
2. **Client Mode** (CLI): Connects to the daemon to execute commands

#### Daemon Mode

Start the simulator daemon in the background:

```bash
simu daemon
# or
simu
# (no arguments = daemon mode)
```

The daemon:
- Loads **`~/.expressvpnctl/simulator-daemon.json`** (IPC bind + simulation); does not read the client config file
- Starts an IPC server on the configured port (default 19521; see [Configuration](#configuration))
- Runs the state machine in Autopilot mode
- Listens for client commands via TCP sockets
- Handles graceful shutdown on SIGINT (no auto-save) and SIGTERM (saves `trace-sigterm.json`)
- Auto-selects valid regions for connection-related states (Connecting, Connected, Reconnecting, DisconnectingToReconnect) in autopilot mode

Press Ctrl+C to stop the daemon (SIGINT). Container/systemd stop (SIGTERM) saves trace to `trace-sigterm.json` in the daemon's working directory.

#### Client Mode

Execute commands via the CLI client:

```bash
# Show current status
simu status

# Connect to VPN
simu connect
simu connect germany-frankfurt-1

# Disconnect from VPN
simu disconnect

# Monitor state changes
simu monitor
```

### CLI Commands

All client commands communicate with the daemon via IPC.

#### status

Display the current connection state and region:

```bash
simu status
```

Output:
```
State: Connected
Location: usa-new-york-1
Mode: autopilot
Autonomous: Yes
```

#### get [connectionstate|region]

Return **one line** suitable for scripts (unlike `status`, which prints a multi-line summary). Subcommand defaults to `connectionstate` when omitted.

```bash
simu get                    # same as simu get connectionstate
simu get connectionstate    # e.g. Connected
simu get region             # e.g. usa-new-york-1, or N/A when not connected
```

| Subcommand | Output |
|------------|--------|
| `connectionstate` (default) | Current state name only (e.g. `Connected`) |
| `region` | Current region name, or `N/A` if no region is set |

IPC command: `get` with `args: ["connectionstate"]` or `args: ["region"]`.

#### connect [region]

Connect to a VPN region. Region resolution:

| Situation | Effective region |
|-----------|------------------|
| Not connected, no region argument | `usa-new-york-1` (default) |
| Not connected, region specified | Specified region |
| Already connected, region specified | Specified region |
| Already connected, no region argument | Current region (no trace/monitor entry) |

```bash
simu connect
simu connect germany-frankfurt-1
```

When already connected, switching to a **different** region is recorded in trace and shown on monitor (state remains `Connected`, region updates). Reconnecting to the same region or omitting the region while connected produces no new trace/monitor entry.

Valid regions:
- usa-new-york-1 (default)
- germany-frankfurt-1
- japan-tokyo-1
- uk-london-1
- singapore-1

#### disconnect

Disconnect from the VPN:

```bash
simu disconnect
```

#### monitor

Monitor observable changes in real-time. Outputs JSON for each state change or Connected region switch:

```bash
simu monitor
```

Output format:
```json
{"timestamp":"2024-01-15T10:30:45.123Z","state":"Connected","region":"usa-new-york-1"}
{"timestamp":"2024-01-15T10:31:12.456Z","state":"Interrupted","region":"usa-new-york-1"}
{"timestamp":"2024-01-15T10:32:00.000Z","state":"Connected","region":"japan-tokyo-1"}
```

On subscribe, the daemon sends one **initial snapshot** of the current state, then one line per subsequent observable change.

**Delivery guarantees:**
- Each monitor connection receives **at most one** event per observable change (no duplicate lines with the same semantic content)
- Multiple terminals may run `simu monitor` concurrently; each receives its own copy (fan-out), not multiplied copies on a single client
- Re-running `monitor` on the same connection does not stack duplicate subscriptions

**Note**: Matrix self-transitions (e.g., Disconnected → Disconnected) are not displayed or recorded. The probability matrix may include self-transition probabilities (for dwell time simulation). Observable changes—state changes and Connected region switches—trigger monitor and trace entries.

Press Ctrl+C to stop monitoring. The monitor exits gracefully, flushing all pending state changes before termination.

#### save-trace <filepath>

Save the current trace to a file:

```bash
simu save-trace /tmp/my-trace.json
```

The trace file contains all recorded observable changes with timestamps, states, and regions. CLI `connect`/`disconnect` commands are included automatically.

**Note**: Files are saved relative to the daemon's working directory. Use absolute paths for predictable behavior.

#### load-trace <filepath>

Load a trace from a file and start playback mode:

```bash
simu load-trace /tmp/my-trace.json
```

The simulator will replay the recorded state transitions deterministically according to the trace timing.

### Configuration GUI

Start the web-based configuration GUI:

```bash
npm run start:gui
```

Then open http://localhost:3000 in your browser.

The GUI provides:
- **7×7 Transition Matrix Editor**: Visual grid for editing all 49 state transitions
- **Real-time Validation**: Instant feedback on probability sums and parameter constraints
- **File Operations**: Load and save configuration files
- **Output Format Editor**: Customize CLI command output templates

## Architecture

The simulator uses a client-server architecture:

```
┌─────────────────┐     IPC      ┌────────────────────┐
│   CLI_Client    │◄────────────►│ Simulator_Process  │
│  (simu status)  │   TCP/Socket │   (simu daemon)    │
└─────────────────┘              └────────────────────┘
                                          │
                                          ▼
                                 ┌────────────────────┐
                                 │   IPC Server       │
                                 │  (TCP:127.0.0.1)   │
                                 └────────────────────┘
                                          │
                                          ├──────────────────┐
                                          ▼                  ▼
                                 ┌─────────────────┐  ┌──────────────┐
                                 │  State Machine  │  │Trace Manager │
                                 │  (7 VPN states) │  └──────────────┘
                                 └─────────────────┘
```

### Design Principles

Implementation favors **minimalism**, **efficiency**, and **high reliability** (see `requirements.md` NFR-6). The monitor subsystem uses a single bridge observer and O(N) fan-out to clients rather than multiple redundant state-machine subscriptions.

### Components

- **CLI_Client** (`src/cli/index.ts`): Thin client that parses command-line arguments and communicates via IPC
- **Simulator_Process** (`src/daemon/index.ts`): Background process (daemon) that runs the state machine
- **IPC Server** (`src/ipc/index.ts`): TCP socket server for cross-platform communication using NDJSON protocol; **Monitor Bridge**—one state-machine observer fans out to all active monitor TCP connections (minimal, no per-request duplicate subscriptions)
- **State Machine** (`src/state-machine/index.ts`): Core component managing VPN connection states
- **Trace Manager** (`src/trace/index.ts`): Records and replays state transitions

### IPC Protocol

The simulator uses **Newline-Delimited JSON (NDJSON)** for IPC communication:

#### Request Format

```json
{
  "requestId": "1705310450-abc123",
  "command": "connect",
  "region": "germany-frankfurt-1"
}
```

Supported commands:
- `status` - Get current state, region, mode, and autonomous flag
- `get` - Get a single field (`connectionstate` or `region`; pass via `args` in NDJSON)
- `connect [region]` - Connect to VPN region
- `disconnect` - Disconnect from VPN
- `monitor` - Subscribe to state change events
- `save-trace <filepath>` - Save trace to file
- `load-trace <filepath>` - Load trace from file and start playback mode

#### Response Format

```json
{
  "status": "ok",
  "message": "Connected to germany-frankfurt-1",
  "data": {
    "state": "Connected",
    "region": "germany-frankfurt-1",
    "mode": "autopilot",
    "isAutonomous": true
  },
  "requestId": "1705310450-abc123"
}
```

Error response:
```json
{
  "status": "error",
  "message": "Invalid region: invalid-region",
  "requestId": "1705310450-abc123"
}
```

#### Monitor Events

When monitoring, state change events are streamed as JSON lines:

```json
{"timestamp":"2024-01-15T10:30:45.123Z","state":"Connected","region":"usa-new-york-1"}
{"timestamp":"2024-01-15T10:31:12.456Z","state":"Interrupted","region":"usa-new-york-1"}
```

The IPC server keeps a set of monitor sockets and a single bridge observer on the state machine. Each observable change results in **one write per connected monitor client**. This avoids duplicate notifications when several clients monitor at once.

## Configuration

### IPC Configuration

The simulator uses TCP sockets for IPC with the following defaults:

- **Host**: `127.0.0.1` (IPv4 address, not `localhost`)
- **Port**: `19521`
- **Protocol**: NDJSON (Newline-Delimited JSON)

#### Environment Variable Override

Override the IPC port using environment variable (highest priority for the daemon bind; use the same value for CLI commands):

```bash
EXPRESSVPNCTL_PORT=19522 simu daemon
EXPRESSVPNCTL_PORT=19522 simu status
```

Note: Use `EXPRESSVPNCTL_PORT` (not `EXPRESSVPNCTL_SIMULATOR_PORT`). If a client command cannot connect, check that the daemon is running and that `simulator-daemon.json` and `simulator-client.json` use the same `ipc.port` (the CLI prints a hint on connection refused).

#### Configuration Files

The simulator uses `os.homedir()` for cross-platform compatibility:

- **Linux/macOS**: `~/.expressvpnctl/`
- **Windows**: `C:\Users\<username>\.expressvpnctl\`

**Mandatory configuration files** (auto-created on first run):
- **Daemon** (`simulator-daemon.json`): read **only by the daemon process** — IPC bind address/port and simulation parameters
- **Client** (`simulator-client.json`): read **only by CLI client commands** — where to connect (`ipc`) and output options

`simu daemon` does not use the client config file for listening. After changing either file’s `ipc.port`, ensure both files still agree (or set `EXPRESSVPNCTL_PORT` for both).

**Daemon bind priority:** `EXPRESSVPNCTL_PORT` → `simulator-daemon.json` `ipc` → default `127.0.0.1:19521` (tests may pass explicit ports via constructor).

Legacy `simulator.json` files are automatically migrated to the new file names on first run.

### Configuration File Structure

Daemon and client configs are **separate** (see Configuration Separation in `CLAUDE.md`):

```json
// ~/.expressvpnctl/simulator-daemon.json
{
  "version": "1.0",
  "ipc": {
    "port": 19521,
    "host": "127.0.0.1"
  },
  "simulation": {
    "transitions": {
      "Disconnected": {
        "Disconnected": { "probability": 0.7, "minDwellTime": 5, "maxDwellTime": 30 },
        "Connecting": { "probability": 0.3, "minDwellTime": 2, "maxDwellTime": 5 }
      }
    },
    "probabilityTolerance": 0.01
  }
}
```

```json
// ~/.expressvpnctl/simulator-client.json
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

**`output.format`** (client only): `text` (default, human-readable lines) or `json` (machine-readable JSON on stdout for `status`, `get`, `connect`/`disconnect` results, and `monitor` events). Invalid values fall back to `text`. Errors always go to stderr as text.

Valid regions are defined in code (`VALID_REGIONS` in the state machine), not in config files.

### Configuration Priority

1. Environment variable `EXPRESSVPNCTL_PORT` (user override)
2. Config file (`simulator-daemon.json` or `simulator-client.json`)
3. Hardcoded defaults (used only when creating config files)

## Operating Modes

### Terminology: Playbook vs playback

Documentation and requirements use **Playbook** for the trace-replay operating mode. **Implementation and CLI output use `playback`** (not `playbook`):

| Context | Name |
|---------|------|
| README, requirements, user docs | Playbook (trace replay) |
| `simu status` → `Mode:` line | `autopilot` or `playback` |
| State machine `getMode()`, IPC `data.mode`, trace metadata | `autopilot` \| `playback` |
| CLI help (`load-trace`) | “start playback” |

Treat them as the same mode; do not expect the string `playbook` in daemon responses or TypeScript types.

### Autopilot Mode

In Autopilot mode, the simulator autonomously transitions between states based on configured probabilities and dwell times. This is the default mode (`Mode: autopilot` in `simu status`).

- State transitions occur automatically after a random dwell time
- Next state is selected using weighted random selection based on probabilities
- CLI commands (connect/disconnect) can interrupt and resume autopilot; transitions are recorded to trace

### Playbook Mode (playback)

In Playbook mode, the simulator deterministically replays state transitions from a loaded trace file. After `load-trace`, `simu status` shows `Mode: playback`.

- Transitions occur at the same relative times as in the original trace
- After playback completes, the simulator switches back to Autopilot mode
- CLI commands (connect/disconnect) interrupt playback, switch to Autopilot mode, and record observable changes to trace (including Connected region switches on monitor)

## Trace Management

### Saving Traces

Save the current trace to a file:

```bash
simu save-trace /tmp/my-trace.json
```

### Loading Traces

Load a trace from a file and start playback mode:

```bash
simu load-trace /tmp/my-trace.json
```

**Note on File Paths**: Files are saved relative to the daemon's working directory. Use absolute paths (e.g., `/tmp/trace.json`) for predictable behavior.

### Trace File Format

```json
{
  "version": "1.0",
  "metadata": {
    "created": "2024-01-15T10:00:00.000Z",
    "mode": "autopilot"
  },
  "entries": [
    {
      "timestamp": "2024-01-15T10:00:05.123Z",
      "state": "Connecting",
      "region": null
    },
    {
      "timestamp": "2024-01-15T10:00:08.456Z",
      "state": "Connected",
      "region": "usa-new-york-1"
    }
  ]
}
```

## Signal Handling

- **SIGINT (Ctrl+C)**: Graceful shutdown with exit code 0; does not auto-save trace
- **SIGTERM**: Saves current trace to `trace-sigterm.json` in the daemon working directory, then exits with code 0

## Cross-Platform Support

The simulator uses TCP sockets for IPC, ensuring compatibility across:

| Platform | IPC Mechanism | Status |
|----------|--------------|--------|
| Linux | TCP Socket (127.0.0.1) | ✅ Supported |
| macOS | TCP Socket (127.0.0.1) | ✅ Supported |
| Windows | TCP Socket (127.0.0.1) | ✅ Supported |

### Platform-Specific Notes

- **IPv4 Address**: Uses `127.0.0.1` instead of `localhost` to avoid IPv6 resolution issues on Windows
- **Signal Handling**: SIGINT/SIGTERM on the daemon; monitor clients exit gracefully on Ctrl+C or socket close (TCP IPC is the same on all platforms)
- **Config Paths**: Uses `os.homedir()` for platform-agnostic home directory
- **Path Separators**: Uses `path.join()` for correct path separators on each platform

### Running Multiple Instances

For testing or development, use unique ports:

```bash
# Terminal 1: Start daemon on port 19522
EXPRESSVPNCTL_PORT=19522 simu daemon

# Terminal 2: Connect to port 19522
EXPRESSVPNCTL_PORT=19522 simu status
```

## Development

### Run Tests

```bash
# Run all tests (parallel, 3 threads)
npm test

# Run tests with coverage
npm run test:coverage

# Run specific test file
npm test -- src/ipc/ipc-cross-platform.test.ts

# Run tests in sequential mode (for debugging)
npx vitest run --no-coverage --single-thread
```

### Build

```bash
npm run build
```

### Project Structure

```
src/
├── cli/           # CLI entry point and client
├── config/        # Configuration management
├── daemon/        # Daemon process (simulator server)
├── gui/           # Web-based GUI
├── ipc/           # IPC client-server communication
├── state-machine/ # Core state machine logic
└── trace/         # Trace recording and replay
```

### Test Coverage

The project maintains 80%+ test coverage:

- **IPC Module**: 96.44% statements, 93.13% branches
- **Daemon**: 96% statements, 87.5% branches
- **State Machine**: 93.09% statements, 98.27% branches
- **Total**: 387 tests across 28 test files

### Testing Guidelines

- **Test Isolation**: Each test uses unique ports to avoid conflicts
- **Cleanup**: Always cleanup resources in `afterEach` hooks
- **File Size**: Test files must not exceed 1000 lines
- **Parallel Execution**: Tests run in parallel by default (3 threads)
- **Cross-Platform**: Tests verify Linux, macOS, and Windows compatibility

## License

MIT
