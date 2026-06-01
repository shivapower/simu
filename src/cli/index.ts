#!/usr/bin/env node

import { IPCClient, IPCConfig } from '../ipc/index.js';
import { Daemon } from '../daemon/index.js';
import { ConfigurationManager, ClientConfig } from '../config/index.js';
import { GUIServer } from '../gui/index.js';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { realpathSync } from 'fs';
import { fileURLToPath } from 'url';

/**
 * Parsed command structure
 */
export interface ParsedCommand {
  /** Command type */
  type: 'connect' | 'disconnect' | 'status' | 'monitor' | 'daemon' | 'gui' | 'save-trace' | 'load-trace' | 'get' | 'unknown';
  /** Command arguments */
  args: string[];
  /** Original raw input */
  raw: string;
}

/**
 * Parse a command line input into a structured command
 * @param input - Raw command line input
 * @returns Parsed command structure
 */
export function parseCommand(input: string): ParsedCommand {
  const trimmed = input.trim();

  if (!trimmed) {
    return { type: 'unknown', args: [], raw: input };
  }

  // Split by whitespace
  const parts = trimmed.split(/\s+/);
  const command = parts[0].toLowerCase();
  const args = parts.slice(1);

  // Map command strings to command types
  switch (command) {
    case 'connect':
      return { type: 'connect', args, raw: input };
    case 'disconnect':
      return { type: 'disconnect', args, raw: input };
    case 'status':
      return { type: 'status', args, raw: input };
    case 'monitor':
      return { type: 'monitor', args, raw: input };
    case 'daemon':
      return { type: 'daemon', args, raw: input };
    case 'gui':
      return { type: 'gui', args, raw: input };
    case 'save-trace':
      return { type: 'save-trace', args, raw: input };
    case 'load-trace':
      return { type: 'load-trace', args, raw: input };
    case 'get':
      return { type: 'get', args, raw: input };
    default:
      return { type: 'unknown', args, raw: input };
  }
}

/**
 * Write output to stdout
 * @param message - Message to write
 */
export function writeOutput(message: string): void {
  process.stdout.write(message + '\n');
}

/**
 * Write error to stderr
 * @param message - Error message to write
 */
export function writeError(message: string): void {
  process.stderr.write(message + '\n');
}

/** Client stdout format from simulator-client.json */
export type OutputFormat = 'text' | 'json';

export interface ClientSettings {
  ipc: IPCConfig;
  outputFormat: OutputFormat;
}

/**
 * Normalize client output.format; unknown values fall back to text.
 */
export function normalizeOutputFormat(value: unknown): OutputFormat {
  return value === 'json' ? 'json' : 'text';
}

export function formatStatusOutput(
  format: OutputFormat,
  data: { state: string; region: string | null; mode: string; isAutonomous: boolean }
): string[] {
  if (format === 'json') {
    return [JSON.stringify({
      state: data.state,
      region: data.region,
      mode: data.mode,
      isAutonomous: data.isAutonomous,
    })];
  }
  return [
    `State: ${data.state}`,
    `Location: ${data.region ?? 'N/A'}`,
    `Mode: ${data.mode}`,
    `Autonomous: ${data.isAutonomous ? 'Yes' : 'No'}`,
  ];
}

export function formatGetOutput(
  format: OutputFormat,
  subCommand: string,
  data: { state?: string; region?: string | null }
): string {
  if (subCommand === 'region') {
    if (format === 'json') {
      return JSON.stringify({ region: data.region ?? null });
    }
    return data.region ?? 'N/A';
  }
  if (format === 'json') {
    return JSON.stringify({ state: data.state });
  }
  return data.state ?? '';
}

export function formatCommandResultOutput(
  format: OutputFormat,
  response: { status: string; message?: string; data?: unknown }
): string {
  if (format === 'json') {
    return JSON.stringify({
      status: response.status,
      message: response.message,
      data: response.data,
    });
  }
  return response.message ?? '';
}

export function formatMonitorEventOutput(
  format: OutputFormat,
  event: { state: string; timestamp: string; region: string | null }
): string {
  if (format === 'json') {
    return JSON.stringify({
      state: event.state,
      timestamp: event.timestamp,
      region: event.region,
    });
  }
  return `${event.timestamp} ${event.state} ${event.region ?? 'N/A'}`;
}

/**
 * Hint when client cannot reach daemon (often mismatched simulator-daemon.json vs simulator-client.json ports)
 */
function writeIpcMismatchHint(errorMessage: string): void {
  const lower = errorMessage.toLowerCase();
  if (
    lower.includes('econnrefused') ||
    lower.includes('connect econnrefused') ||
    lower.includes('connection refused')
  ) {
    writeError(
      'Hint: Ensure the daemon is running and simulator-daemon.json ipc.port matches simulator-client.json (or set EXPRESSVPNCTL_PORT for both).'
    );
  }
}

/**
 * Get IPC configuration from environment variable
 * @returns IPC configuration or null if not set
 */
function getIPCConfigFromEnv(): IPCConfig | null {
  const envPort = process.env.EXPRESSVPNCTL_PORT;
  if (!envPort) {
    return null;
  }

  const port = parseInt(envPort, 10);
  if (isNaN(port)) {
    throw new Error(`Invalid EXPRESSVPNCTL_PORT: ${envPort}`);
  }

  process.stderr.write(`Using EXPRESSVPNCTL_PORT=${port} (environment variable)\n`);
  return {
    port,
    host: '127.0.0.1',
  };
}

/**
 * Load client configuration from disk (or create/migrate defaults).
 */
async function loadClientConfigFromFile(): Promise<ClientConfig> {
  const configPath = path.join(os.homedir(), '.expressvpnctl', 'simulator-client.json');
  const oldConfigPath = path.join(os.homedir(), '.expressvpnctl', 'simulator.json');

  try {
    const fileContent = await fs.readFile(configPath, 'utf-8');
    return JSON.parse(fileContent) as ClientConfig;
  } catch {
    // File doesn't exist, try migration or create default
    try {
      await fs.access(oldConfigPath);
      process.stderr.write(`Migrating configuration from ${oldConfigPath} to ${configPath}\n`);
      const oldContent = await fs.readFile(oldConfigPath, 'utf-8');
      const oldConfig = JSON.parse(oldContent);

      const newConfig: ClientConfig = {
        version: oldConfig.version || '1.0',
        ipc: {
          port: oldConfig.ipc?.port || 19521,
          host: oldConfig.ipc?.host || '127.0.0.1'
        },
        output: {
          format: 'text'
        }
      };

      const dir = path.dirname(configPath);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(configPath, JSON.stringify(newConfig, null, 2), 'utf-8');
      process.stderr.write(`Old configuration kept at ${oldConfigPath}\n`);

      return newConfig;
    } catch {
      // Create default client config
      const configManager = new ConfigurationManager();
      const defaultConfig = configManager.getDefaultClientConfig();

      const dir = path.dirname(configPath);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(configPath, JSON.stringify(defaultConfig, null, 2), 'utf-8');

      return defaultConfig;
    }
  }
}

/**
 * Resolve IPC and output format for CLI client commands.
 */
async function resolveClientSettings(explicitIpc: IPCConfig | null): Promise<ClientSettings> {
  let outputFormat: OutputFormat = 'text';
  let ipc: IPCConfig;

  if (explicitIpc) {
    ipc = explicitIpc;
  } else {
    const config = await loadClientConfigFromFile();
    ipc = {
      port: config.ipc.port,
      host: config.ipc.host,
    };
    outputFormat = normalizeOutputFormat(config.output?.format);
  }

  const envConfig = getIPCConfigFromEnv();
  if (envConfig) {
    ipc = envConfig;
  }

  return { ipc, outputFormat };
}

/**
 * CLI application class
 * Manages IPC client communication with simulator daemon
 */
export class CLI {
  private ipcClient: IPCClient | null;
  private explicitIpc: IPCConfig | null;
  private clientSettings: ClientSettings | null;
  private outputFormat: OutputFormat;

  constructor(config?: IPCConfig) {
    this.ipcClient = null;
    this.explicitIpc = config || null;
    this.clientSettings = null;
    this.outputFormat = 'text';
  }

  private async ensureClientSettings(): Promise<ClientSettings> {
    if (this.clientSettings) {
      return this.clientSettings;
    }

    this.clientSettings = await resolveClientSettings(this.explicitIpc);
    return this.clientSettings;
  }

  /**
   * Start the CLI in daemon mode
   */
  async startDaemon(): Promise<void> {
    const daemon = new Daemon();

    try {
      await daemon.start();
      const { host, port } = daemon.getIPCServer().getServerInfo();
      writeOutput(`Simulator daemon started on ${host}:${port}`);
      writeOutput('Press Ctrl+C to stop');

    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to start daemon';
      writeError(`Error: ${message}`);
      process.exit(1);
    }
  }

  /**
   * Start the GUI server
   */
  async startGUI(): Promise<void> {
    const port = 3000;
    const guiServer = new GUIServer(port);

    try {
      guiServer.start();
      writeOutput(`GUI server started on http://localhost:${port}/`);
      writeOutput('Press Ctrl+C to stop');

      // Handle graceful shutdown
      process.on('SIGINT', () => {
        guiServer.stop();
        process.exit(0);
      });

    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to start GUI';
      writeError(`Error: ${message}`);
      process.exit(1);
    }
  }

  /**
   * Handle a command using IPC client
   * @param input - Raw command input
   */
  async handleCommand(input: string): Promise<void> {
    const command = parseCommand(input);

    if (command.type === 'daemon') {
      await this.startDaemon();
      return;
    }

    if (command.type === 'gui') {
      await this.startGUI();
      return;
    }

    await this.executeCommand(command);
  }

  /**
   * Execute a command using IPC client
   * @param command - Parsed command
   */
  private async executeCommand(command: ParsedCommand): Promise<void> {
    const { ipc, outputFormat } = await this.ensureClientSettings();
    this.outputFormat = outputFormat;
    const ipcClient = new IPCClient(ipc);

    try {
      await ipcClient.connect();

      // Execute the appropriate command
      switch (command.type) {
        case 'status':
          await this.handleStatus(ipcClient);
          break;
        case 'connect':
          await this.handleConnect(ipcClient, command.args);
          break;
        case 'disconnect':
          await this.handleDisconnect(ipcClient);
          break;
        case 'monitor':
          await this.handleMonitor(ipcClient, command.args);
          break;
        case 'save-trace':
          await this.handleSaveTrace(ipcClient, command.args);
          break;
        case 'load-trace':
          await this.handleLoadTrace(ipcClient, command.args);
          break;
        case 'get':
          await this.handleGet(ipcClient, command.args);
          break;
        case 'gui':
          // Already handled above
          break;
        case 'unknown':
          this.handleUnknownCommand(command.raw);
          break;
        case 'daemon':
          // Already handled above
          break;
      }

      // Disconnect after command completion (except for monitor)
      if (command.type !== 'monitor') {
        await ipcClient.disconnect();
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Command failed';
      writeError(`Error: ${message}`);
      writeIpcMismatchHint(message);
      process.exit(1);
    }
  }

  /**
   * Handle status command
   */
  private async handleStatus(ipcClient: IPCClient): Promise<void> {
    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'status',
    });

    if (response.status === 'ok' && response.data) {
      const data = response.data as { state: string; region: string | null; mode: string; isAutonomous: boolean };
      for (const line of formatStatusOutput(this.outputFormat, data)) {
        writeOutput(line);
      }
    } else {
      writeError(`Error: ${response.message || 'Status request failed'}`);
      process.exit(1);
    }
  }

  /**
   * Handle connect command
   * @param args - Command arguments (optional region)
   */
  private async handleConnect(ipcClient: IPCClient, args: string[]): Promise<void> {
    const region = args.length > 0 ? args[0] : 'usa-new-york-1';

    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'connect',
      region,
    });

    if (response.status === 'ok') {
      writeOutput(formatCommandResultOutput(this.outputFormat, response));
    } else {
      writeError(`Error: ${response.message || 'Connection failed'}`);
      process.exit(1);
    }
  }

  /**
   * Handle disconnect command
   */
  private async handleDisconnect(ipcClient: IPCClient): Promise<void> {
    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'disconnect',
    });

    if (response.status === 'ok') {
      writeOutput(formatCommandResultOutput(this.outputFormat, response));
    } else {
      writeError(`Error: ${response.message || 'Disconnect failed'}`);
      process.exit(1);
    }
  }

  /**
   * Handle monitor command
   * @param args - Command arguments (monitor type, optional)
   */
  private async handleMonitor(ipcClient: IPCClient, args: string[]): Promise<void> {
    // Validate arguments - 'connectionstate' is the only supported type
    // If no args, default to connectionstate
    const monitorType = args.length > 0 ? args[0].toLowerCase() : 'connectionstate';

    // Only support 'connectionstate' monitoring
    if (monitorType !== 'connectionstate') {
      writeError(`Error: Unknown monitor type '${monitorType}'`);
      writeError('Usage: monitor [connectionstate]');
      process.exit(1);
      return;
    }

    // Subscribe to monitor events
    const unsubscribe = ipcClient.onMonitorEvent((event) => {
      writeOutput(formatMonitorEventOutput(this.outputFormat, event));
    });

    // Send monitor command to server
    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'monitor',
    });

    if (response.status !== 'ok') {
      writeError(`Error: ${response.message || 'Monitor failed'}`);
      process.exit(1);
      return;
    }

    // Graceful shutdown function
    const gracefulShutdown = async (): Promise<void> => {
      await new Promise(resolve => setTimeout(resolve, 100));

      unsubscribe();

      if (ipcClient.getClientInfo().isConnected) {
        await ipcClient.disconnect();
      }

      await new Promise<void>(resolve => {
        process.stdout.write('', () => resolve());
      });
    };

    // Handle SIGINT (Ctrl+C)
    process.on('SIGINT', async () => {
      await gracefulShutdown();
      process.exit(0);
    });

    // Handle normal exit when daemon stops/socket closes
    ipcClient.onClose(async () => {
      await gracefulShutdown();
      process.exit(0);
    });
  }

  /**
   * Handle save-trace command
   * @param args - Command arguments (filepath)
   */
  private async handleSaveTrace(ipcClient: IPCClient, args: string[]): Promise<void> {
    if (args.length === 0) {
      writeError('Error: Missing filepath for save-trace command');
      writeError('Usage: simu save-trace <filepath>');
      process.exit(1);
      return;
    }

    const filepath = args[0];
    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'save-trace',
      filepath,
    });

    if (response.status === 'ok') {
      writeOutput(formatCommandResultOutput(this.outputFormat, response));
    } else {
      writeError(`Error: ${response.message || 'Save trace failed'}`);
      process.exit(1);
    }
  }

  /**
   * Handle load-trace command
   * @param args - Command arguments (filepath)
   */
  private async handleLoadTrace(ipcClient: IPCClient, args: string[]): Promise<void> {
    if (args.length === 0) {
      writeError('Error: Missing filepath for load-trace command');
      writeError('Usage: simu load-trace <filepath>');
      process.exit(1);
      return;
    }

    const filepath = args[0];
    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'load-trace',
      filepath,
    });

    if (response.status === 'ok') {
      writeOutput(formatCommandResultOutput(this.outputFormat, response));
    } else {
      writeError(`Error: ${response.message || 'Load trace failed'}`);
      process.exit(1);
    }
  }

  /**
   * Handle get command
   * @param ipcClient - IPC client
   * @param args - Command arguments (subcommand like 'connectionstate', 'region')
   */
  private async handleGet(ipcClient: IPCClient, args: string[]): Promise<void> {
    const subCommand = args.length > 0 ? args[0].toLowerCase() : 'connectionstate';

    const response = await ipcClient.sendRequest({
      requestId: ipcClient.generateRequestId(),
      command: 'get',
      args: [subCommand],
    });

    if (response.status === 'ok' && response.data) {
      const data = response.data as { state?: string; region?: string | null };

      if (subCommand === 'connectionstate' || subCommand === 'region') {
        writeOutput(formatGetOutput(this.outputFormat, subCommand, data));
      } else if (data.state) {
        writeOutput(formatGetOutput(this.outputFormat, 'connectionstate', data));
      } else {
        writeError('Error: No data returned');
        process.exit(1);
      }
    } else {
      writeError(`Error: ${response.message || 'Get request failed'}`);
      process.exit(1);
    }
  }

  /**
   * Handle unknown command
   * @param raw - Raw command input
   */
  private handleUnknownCommand(raw: string): void {
    const commandName = raw.trim().split(/\s+/)[0];
    writeError(`Error: Unknown command '${commandName}'`);
    writeError('Usage: simu [connect|disconnect|status|monitor|daemon|gui|save-trace|load-trace|get]');
    writeError('       simu daemon                 # Start simulator daemon');
    writeError('       simu gui                    # Start configuration GUI');
    writeError('       simu connect [region]       # Connect to VPN');
    writeError('       simu disconnect             # Disconnect from VPN');
    writeError('       simu status                 # Show connection status');
    writeError('       simu monitor                # Monitor state changes');
    writeError('       simu get <type>             # Get connection info (connectionstate/region)');
    writeError('       simu save-trace <filepath>  # Save current trace to file');
    writeError('       simu load-trace <filepath>  # Load trace and start playback');
    process.exit(1);
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    const cli = new CLI();
    await cli.startDaemon();
    return;
  }

  const command = args.join(' ');
  const cli = new CLI();
  await cli.handleCommand(command);
}

// Run main if this is the entry point
if (realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main().catch(error => {
    const message = error instanceof Error ? error.message : 'Unknown error';
    process.stderr.write(`Error: ${message}\n`);
    process.exit(1);
  });
}