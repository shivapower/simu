import { ConnectionState, IStateMachine, IStateObserver, OperatingMode } from '../state-machine/index.js';
import { TraceManager } from '../trace/index.js';
import * as net from 'net';
import { EventEmitter } from 'events';

/**
 * IPC request interface
 */
export interface IPCRequest {
  requestId: string;
  command: 'connect' | 'disconnect' | 'status' | 'monitor' | 'save-trace' | 'load-trace' | 'get';
  region?: string;
  filepath?: string;
  args?: string[];
}

/**
 * IPC response interface
 */
export interface IPCResponse {
  status: 'ok' | 'error';
  message?: string;
  data?: unknown;
  requestId: string;
}

/**
 * Monitor event for streaming state changes
 */
export interface MonitorEvent {
  timestamp: string;
  state: string;
  region: string | null;
}

/**
 * IPC server configuration
 */
export interface IPCConfig {
  host?: string;
  port?: number;
}

/**
 * Server information
 */
export interface ServerInfo {
  host: string;
  port: number;
  isRunning: boolean;
}

/**
 * Valid VPN regions
 */
const VALID_REGIONS = [
  'usa-new-york-1',
  'germany-frankfurt-1',
  'japan-tokyo-1',
  'uk-london-1',
  'singapore-1'
] as const;

type Region = typeof VALID_REGIONS[number];

const DEFAULT_REGION: Region = 'usa-new-york-1';
const DEFAULT_PORT = 19521;
const DEFAULT_TIMEOUT = 5000;

/**
 * Client information
 */
export interface ClientInfo {
  host: string;
  port: number;
  isConnected: boolean;
}

/**
 * Validate if a region name is valid
 */
function isValidRegion(region: string): region is Region {
  return VALID_REGIONS.includes(region as Region);
}

/**
 * IPC Server class for handling client-server communication
 * Implements TCP socket server with NDJSON protocol
 */
export class IPCServer extends EventEmitter {
  private server: net.Server;
  private stateMachine: IStateMachine;
  private traceManager: TraceManager;
  private config: Required<IPCConfig>;
  private monitorClients: Set<net.Socket>;
  private monitorBridgeObserver: IStateObserver;
  private monitorBridgeSubscribed: boolean;
  private isRunning: boolean;

  constructor(stateMachine: IStateMachine, config: IPCConfig = {}, traceManager?: TraceManager) {
    super();
    this.stateMachine = stateMachine;
    this.traceManager = traceManager || new TraceManager();
    this.config = {
      host: config.host || '127.0.0.1',
      port: config.port || DEFAULT_PORT,
    };
    this.monitorClients = new Set();
    this.monitorBridgeSubscribed = false;
    this.monitorBridgeObserver = {
      onStateChange: (state: ConnectionState, timestamp: Date, region: string | null) => {
        this.fanOutMonitorEvent({
          timestamp: timestamp.toISOString(),
          state: state.toString(),
          region,
        });
      },
    };
    this.isRunning = false;

    this.server = net.createServer((socket) => {
      this.handleClientConnection(socket);
    });
  }

  /**
   * Start the IPC server
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    return new Promise((resolve, reject) => {
      this.server.listen(this.config.port, this.config.host, () => {
        this.isRunning = true;
        resolve();
      });

      this.server.on('error', (error) => {
        reject(error);
      });
    });
  }

  /**
   * Stop the IPC server
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    return new Promise((resolve) => {
      // Proactively close all client connections before closing server
      for (const client of this.monitorClients) {
        try {
          client.end();
        } catch {
          // Ignore errors when closing sockets
        }
      }

      this.monitorClients.clear();
      this.teardownMonitorBridge();

      this.server.close(() => {
        this.isRunning = false;
        resolve();
      });
    });
  }

  /**
   * Get server information
   */
  getServerInfo(): ServerInfo {
    return {
      host: this.config.host,
      port: this.config.port,
      isRunning: this.isRunning,
    };
  }

  /**
   * Handle a new client connection
   */
  private handleClientConnection(socket: net.Socket): void {
    let buffer = '';

    socket.on('data', (data: Buffer) => {
      buffer += data.toString();

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.trim()) {
          this.handleClientMessage(socket, line.trim());
        }
      }
    });

    socket.on('error', (error) => {
      // Log socket errors but don't crash the server
      this.emit('error', error);
    });

    socket.on('close', () => {
      this.removeMonitorClient(socket);
    });
  }

  /**
   * Handle a message from a client
   */
  private async handleClientMessage(socket: net.Socket, message: string): Promise<void> {
    let request: IPCRequest;

    try {
      request = JSON.parse(message);
    } catch (error) {
      const response: IPCResponse = {
        status: 'error',
        message: 'Invalid request format',
        requestId: 'unknown',
      };
      this.sendResponse(socket, response);
      return;
    }

    try {
      const response = await this.handleRequest(request, socket);
      this.sendResponse(socket, response);
    } catch (error: unknown) {
      const response: IPCResponse = {
        status: 'error',
        message: error instanceof Error ? error.message : 'Unknown error',
        requestId: request.requestId,
      };
      this.sendResponse(socket, response);
    }
  }

  /**
   * Send a response to a client
   */
  private sendResponse(socket: net.Socket, response: IPCResponse): void {
    const message = JSON.stringify(response) + '\n';
    socket.write(message);
  }

  /**
   * Handle an IPC request
   */
  async handleRequest(request: IPCRequest, socket: net.Socket | null = null): Promise<IPCResponse> {
    switch (request.command) {
      case 'status':
        return this.handleStatus(request);
      case 'connect':
        return this.handleConnect(request);
      case 'disconnect':
        return this.handleDisconnect(request);
      case 'monitor':
        return this.handleMonitor(request, socket);
      case 'save-trace':
        return this.handleSaveTrace(request);
      case 'load-trace':
        return this.handleLoadTrace(request);
      case 'get':
        return this.handleGet(request);
      default:
        return {
          status: 'error',
          message: `Unknown command: ${request.command}`,
          requestId: request.requestId,
        };
    }
  }

  /**
   * Handle status command
   */
  private handleStatus(request: IPCRequest): IPCResponse {
    const state = this.stateMachine.getCurrentState();
    const region = this.stateMachine.getCurrentRegion();
    const mode = this.stateMachine.getMode();
    const isAutonomous = this.stateMachine.isAutonomousMode();

    return {
      status: 'ok',
      data: {
        state: state.toString(),
        region,
        mode,
        isAutonomous,
      },
      requestId: request.requestId,
    };
  }

  /**
   * Handle connect command
   */
  private handleConnect(request: IPCRequest): IPCResponse {
    let region: string;
    if (request.region) {
      region = request.region;
    } else if (this.stateMachine.getCurrentState() === ConnectionState.Connected) {
      region = this.stateMachine.getCurrentRegion() ?? DEFAULT_REGION;
    } else {
      region = DEFAULT_REGION;
    }

    if (!isValidRegion(region)) {
      return {
        status: 'error',
        message: `Invalid region: ${region}`,
        requestId: request.requestId,
      };
    }

    try {
      this.stateMachine.stopAutonomousTransitions();
      this.stateMachine.transitionTo(ConnectionState.Connected, region);
      this.stateMachine.startAutopilot();

      return {
        status: 'ok',
        message: `Connected to ${region}`,
        requestId: request.requestId,
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to connect',
        requestId: request.requestId,
      };
    }
  }

  /**
   * Handle disconnect command
   */
  private handleDisconnect(request: IPCRequest): IPCResponse {
    this.stateMachine.stopAutonomousTransitions();
    this.stateMachine.transitionTo(ConnectionState.Disconnected);
    this.stateMachine.startAutopilot();

    return {
      status: 'ok',
      message: 'Disconnected',
      requestId: request.requestId,
    };
  }

  /**
   * Handle monitor command — Scheme A: single bridge observer, fan-out to monitorClients
   */
  private handleMonitor(request: IPCRequest, socket: net.Socket | null = null): IPCResponse {
    if (socket) {
      this.monitorClients.add(socket);
      this.ensureMonitorBridge();
      this.sendInitialMonitorSnapshot(socket);
    } else {
      this.ensureMonitorBridge();
    }

    return {
      status: 'ok',
      message: 'Monitor started',
      requestId: request.requestId,
    };
  }

  private ensureMonitorBridge(): void {
    if (!this.monitorBridgeSubscribed) {
      this.stateMachine.subscribe(this.monitorBridgeObserver);
      this.monitorBridgeSubscribed = true;
    }
  }

  private teardownMonitorBridge(): void {
    if (this.monitorBridgeSubscribed) {
      this.stateMachine.unsubscribe(this.monitorBridgeObserver);
      this.monitorBridgeSubscribed = false;
    }
  }

  private removeMonitorClient(socket: net.Socket): void {
    this.monitorClients.delete(socket);
    if (this.monitorClients.size === 0) {
      this.teardownMonitorBridge();
    }
  }

  private sendInitialMonitorSnapshot(socket: net.Socket): void {
    this.sendMonitorEvent(socket, {
      timestamp: new Date().toISOString(),
      state: this.stateMachine.getCurrentState().toString(),
      region: this.stateMachine.getCurrentRegion(),
    });
  }

  private fanOutMonitorEvent(event: MonitorEvent): void {
    for (const client of this.monitorClients) {
      if (client.destroyed || !client.writable) {
        this.monitorClients.delete(client);
        continue;
      }
      this.sendMonitorEvent(client, event);
    }

    if (this.monitorClients.size === 0) {
      this.teardownMonitorBridge();
    }
  }

  /**
   * Send a monitor event to a client
   */
  private sendMonitorEvent(socket: net.Socket, event: MonitorEvent): void {
    const message = JSON.stringify(event) + '\n';
    socket.write(message);
  }

  /**
   * Handle save-trace command
   */
  private async handleSaveTrace(request: IPCRequest): Promise<IPCResponse> {
    if (!request.filepath || request.filepath.trim() === '') {
      return {
        status: 'error',
        message: 'Missing filepath parameter for save-trace command',
        requestId: request.requestId,
      };
    }

    try {
      await this.traceManager.saveTrace(request.filepath);
      return {
        status: 'ok',
        message: `Trace saved to ${request.filepath}`,
        requestId: request.requestId,
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to save trace';
      return {
        status: 'error',
        message: `Failed to save trace: ${errorMessage}`,
        requestId: request.requestId,
      };
    }
  }

  /**
   * Handle load-trace command
   */
  private async handleLoadTrace(request: IPCRequest): Promise<IPCResponse> {
    if (!request.filepath || request.filepath.trim() === '') {
      return {
        status: 'error',
        message: 'Missing filepath parameter for load-trace command',
        requestId: request.requestId,
      };
    }

    try {
      // Load trace from file
      const trace = await this.traceManager.loadTrace(request.filepath);

      // Create new trace for recording during playback
      this.traceManager.clearTrace();

      // Switch to playback mode
      (this.stateMachine as any).startPlayback(trace, false);

      // Notify observers of initial state
      const initialObserver = {
        onStateChange: (state: ConnectionState, timestamp: Date, region: string | null) => {
          // Initial state is already set, this is a no-op
        },
      };
      this.stateMachine.subscribe(initialObserver);

      return {
        status: 'ok',
        message: `Trace loaded from ${request.filepath}, starting playback`,
        requestId: request.requestId,
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load trace';
      return {
        status: 'error',
        message: `Failed to load trace: ${errorMessage}`,
        requestId: request.requestId,
      };
    }
  }

  /**
   * Handle get command
   * Returns requested information based on subcommand
   */
  private handleGet(request: IPCRequest): IPCResponse {
    const subcommand = request.args?.[0] || 'connectionstate';

    switch (subcommand) {
      case 'connectionstate':
        return this.handleGetConnectionState(request);
      case 'region':
        return this.handleGetRegion(request);
      default:
        return {
          status: 'error',
          message: `Unknown subcommand: ${subcommand}`,
          requestId: request.requestId,
        };
    }
  }

  /**
   * Handle get connectionstate subcommand
   */
  private handleGetConnectionState(request: IPCRequest): IPCResponse {
    const state = this.stateMachine.getCurrentState();

    return {
      status: 'ok',
      data: {
        state: state.toString(),
      },
      requestId: request.requestId,
    };
  }

  /**
   * Handle get region subcommand
   */
  private handleGetRegion(request: IPCRequest): IPCResponse {
    const region = this.stateMachine.getCurrentRegion();

    return {
      status: 'ok',
      data: {
        region,
      },
      requestId: request.requestId,
    };
  }
}

/**
 * IPC Client class for connecting to IPC server
 * Implements TCP socket client with NDJSON protocol
 */
export class IPCClient extends EventEmitter {
  private socket: net.Socket | null;
  private config: Required<IPCConfig>;
  private requestMap: Map<string, (response: IPCResponse) => void>;
  private monitorCallbacks: Set<(event: MonitorEvent) => void>;
  private timeout: number;
  private buffer: string;

  constructor(config: IPCConfig & { timeout?: number } = {}) {
    super();
    this.socket = null;
    this.config = {
      host: config.host || '127.0.0.1',
      port: config.port || DEFAULT_PORT,
    };
    this.requestMap = new Map();
    this.monitorCallbacks = new Set();
    this.timeout = config.timeout || DEFAULT_TIMEOUT;
    this.buffer = '';
  }

  /**
   * Connect to the IPC server
   */
  async connect(): Promise<void> {
    if (this.socket) {
      return;
    }

    return new Promise((resolve, reject) => {
      this.socket = new net.Socket();

      this.socket.on('connect', () => {
        // Enable TCP keepalive to detect connection drops
        this.socket?.setKeepAlive(true, 1000);
        // Disable socket timeout for long-running connections (e.g., monitor)
        this.socket?.setTimeout(0);
        resolve();
      });

      this.socket.on('data', (data: Buffer) => {
        this.handleData(data);
      });

      this.socket.on('error', (error) => {
        this.socket = null;
        reject(error);
      });

      this.socket.on('close', () => {
        this.socket = null;
        this.emit('close');
      });

      this.socket.setTimeout(this.timeout, () => {
        this.socket?.destroy();
        this.socket = null;
        reject(new Error('Connection timeout'));
      });

      this.socket.connect(this.config.port, this.config.host);
    });
  }

  /**
   * Disconnect from the IPC server
   */
  async disconnect(): Promise<void> {
    if (!this.socket) {
      return;
    }

    return new Promise((resolve) => {
      this.socket!.on('close', () => {
        this.socket = null;
        this.requestMap.clear();
        resolve();
      });

      this.socket!.end();
    });
  }

  /**
   * Get client information
   */
  getClientInfo(): ClientInfo {
    return {
      host: this.config.host,
      port: this.config.port,
      isConnected: this.socket !== null,
    };
  }

  /**
   * Generate a unique request ID
   */
  generateRequestId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
  }

  /**
   * Send a request to the server
   */
  async sendRequest(request: IPCRequest): Promise<IPCResponse> {
    if (!this.socket) {
      throw new Error('Not connected to server');
    }

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.requestMap.delete(request.requestId);
        reject(new Error('Request timeout'));
      }, this.timeout);

      this.requestMap.set(request.requestId, (response) => {
        clearTimeout(timeoutId);
        // Resolve all responses, including errors
        resolve(response);
      });

      const message = JSON.stringify(request) + '\n';
      this.socket!.write(message);
    });
  }

  /**
   * Subscribe to monitor events
   */
  onMonitorEvent(callback: (event: MonitorEvent) => void): () => void {
    this.monitorCallbacks.add(callback);

    return () => {
      this.monitorCallbacks.delete(callback);
    };
  }

  /**
   * Listen to socket close events
   * @param listener - Event listener callback
   */
  onClose(listener: () => void): void {
    this.on('close', listener);
  }

  /**
   * Handle incoming data from the server
   */
  private handleData(data: Buffer): void {
    this.buffer += data.toString();

    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.trim()) {
        continue;
      }

      try {
        const parsed = JSON.parse(line);

        if ('status' in parsed && 'requestId' in parsed) {
          // This is an IPCResponse
          const response = parsed as IPCResponse;
          const callback = this.requestMap.get(response.requestId);
          if (callback) {
            callback(response);
            this.requestMap.delete(response.requestId);
          }
        } else if ('timestamp' in parsed && 'state' in parsed) {
          // This is a MonitorEvent
          const event = parsed as MonitorEvent;
          for (const callback of this.monitorCallbacks) {
            callback(event);
          }
        }
      } catch (error) {
        // Ignore malformed JSON
      }
    }
  }
}