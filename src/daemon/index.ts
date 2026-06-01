import { StateMachine } from '../state-machine/index.js';
import { TraceManager } from '../trace/index.js';
import { ConfigurationManager } from '../config/index.js';
import { IPCServer, IPCConfig } from '../ipc/index.js';
import * as os from 'os';
import * as path from 'path';

/**
 * Runtime options for the daemon process (not the on-disk DaemonConfig JSON shape)
 */
export interface DaemonConfig {
  /** Override IPC port (tests); lower priority than EXPRESSVPNCTL_PORT */
  ipcPort?: number;
  /** Override IPC host (tests); used with ipcPort */
  ipcHost?: string;
  configPath?: string;
  tracePath?: string;
}

const DEFAULT_IPC_HOST = '127.0.0.1';
const DEFAULT_IPC_PORT = 19521;

/**
 * Daemon class for the simulator process
 * Manages state machine, trace manager, config manager, and IPC server
 */
export class Daemon {
  private stateMachine: StateMachine;
  private traceManager: TraceManager;
  private configManager: ConfigurationManager;
  private ipcServer: IPCServer | null;
  private isRunningState: boolean;
  private configPath: string;
  private tracePath: string | null;
  private explicitIpc: IPCConfig | null;

  constructor(config: DaemonConfig = {}) {
    this.stateMachine = new StateMachine();
    this.traceManager = new TraceManager();
    this.configManager = new ConfigurationManager();
    this.ipcServer = null;
    this.isRunningState = false;
    this.configPath = config.configPath || path.join(os.homedir(), '.expressvpnctl', 'simulator-daemon.json');
    this.tracePath = config.tracePath || null;

    if (config.ipcPort !== undefined || config.ipcHost !== undefined) {
      this.explicitIpc = {
        host: config.ipcHost ?? DEFAULT_IPC_HOST,
        port: config.ipcPort ?? DEFAULT_IPC_PORT,
      };
    } else {
      this.explicitIpc = null;
    }

    this.stateMachine.setTransitionMatrix(this.configManager.getTransitionMatrix());

    this.stateMachine.setTraceRecorder((entry) => {
      this.traceManager.recordEntry(entry);
    });

    this.setupSignalHandlers();
  }

  /**
   * Resolve daemon IPC bind settings.
   * Priority: EXPRESSVPNCTL_PORT > constructor override > simulator-daemon.json > defaults
   */
  private resolveIpcConfig(): IPCConfig {
    const envPort = process.env.EXPRESSVPNCTL_PORT;
    if (envPort) {
      const port = parseInt(envPort, 10);
      if (isNaN(port)) {
        throw new Error(`Invalid EXPRESSVPNCTL_PORT: ${envPort}`);
      }
      if (process.env.NODE_ENV !== 'test') {
        process.stderr.write(`Using EXPRESSVPNCTL_PORT=${port} (environment variable)\n`);
      }
      return { host: DEFAULT_IPC_HOST, port };
    }

    if (this.explicitIpc) {
      return this.explicitIpc;
    }

    return this.configManager.getDaemonIpc();
  }

  /**
   * Start the daemon
   */
  async start(): Promise<void> {
    if (this.isRunningState) {
      return;
    }

    await this.loadConfig();

    const ipcConfig = this.resolveIpcConfig();
    this.ipcServer = new IPCServer(this.stateMachine, ipcConfig, this.traceManager);
    await this.ipcServer.start();

    this.stateMachine.startAutopilot();

    this.isRunningState = true;
  }

  /**
   * Stop the daemon
   */
  async stop(): Promise<void> {
    if (!this.isRunningState) {
      return;
    }

    this.stateMachine.stopAutonomousTransitions();

    if (this.ipcServer) {
      await this.ipcServer.stop();
      this.ipcServer = null;
    }

    this.isRunningState = false;
  }

  /**
   * Check if daemon is running
   */
  isDaemonRunning(): boolean {
    return this.isRunningState;
  }

  /**
   * Get the state machine instance
   */
  getStateMachine(): StateMachine {
    return this.stateMachine;
  }

  /**
   * Get the trace manager instance
   */
  getTraceManager(): TraceManager {
    return this.traceManager;
  }

  /**
   * Get the config manager instance
   */
  getConfigManager(): ConfigurationManager {
    return this.configManager;
  }

  /**
   * Get the IPC server instance (available after start)
   */
  getIPCServer(): IPCServer {
    if (!this.ipcServer) {
      throw new Error('IPC server is not running; call start() first');
    }
    return this.ipcServer;
  }

  /**
   * Save configuration to file
   */
  async saveConfig(): Promise<void> {
    await this.configManager.saveConfig(this.configPath);
  }

  /**
   * Load configuration from file
   */
  async loadConfig(): Promise<void> {
    try {
      const oldConfigPath = path.join(os.homedir(), '.expressvpnctl', 'simulator.json');
      await this.configManager.loadConfig(this.configPath, oldConfigPath);
      this.stateMachine.setTransitionMatrix(this.configManager.getTransitionMatrix());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load configuration';
      throw new Error(`Failed to load configuration from ${this.configPath}: ${message}`);
    }
  }

  /**
   * Save trace to file
   */
  async saveTrace(filepath?: string): Promise<void> {
    const path = filepath || this.tracePath;
    if (!path) {
      throw new Error('No trace path specified');
    }
    await this.traceManager.saveTrace(path);
  }

  /**
   * Load trace from file
   */
  async loadTrace(filepath: string): Promise<void> {
    const trace = await this.traceManager.loadTrace(filepath);

    this.traceManager.clearTrace();
    this.stateMachine.startPlayback(trace, false);
  }

  /**
   * Check if daemon is running (alias for isDaemonRunning)
   */
  isRunning(): boolean {
    return this.isRunningState;
  }

  /**
   * Setup signal handlers for graceful shutdown
   */
  private setupSignalHandlers(): void {
    const handleSigint = async (): Promise<void> => {
      console.log('Received SIGINT, shutting down...');
      await this.stop();
      if (process.env.NODE_ENV !== 'test') {
        process.exit(0);
      }
    };

    const handleSigterm = async (): Promise<void> => {
      console.log('Received SIGTERM, shutting down...');
      try {
        await this.saveTrace('trace-sigterm.json');
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to save trace on SIGTERM';
        console.error(message);
      }
      await this.stop();
      if (process.env.NODE_ENV !== 'test') {
        process.exit(0);
      }
    };

    process.removeAllListeners('SIGINT');
    process.removeAllListeners('SIGTERM');

    process.on('SIGINT', () => {
      void handleSigint();
    });
    process.on('SIGTERM', () => {
      void handleSigterm();
    });
  }
}
