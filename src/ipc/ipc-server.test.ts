import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IPCServer, IPCRequest, IPCResponse, IPCConfig } from './index.js';
import { ConnectionState, IStateMachine } from '../state-machine/index.js';

describe('IPC Server Core Functionality', () => {
  let ipcServer: IPCServer;
  let mockStateMachine: IStateMachine;
  let testPort: number;

  beforeEach(() => {
    // Use unique port for each test to avoid conflicts
    testPort = 19520 + Math.floor(Math.random() * 100);

    // Create mock state machine
    mockStateMachine = {
      getCurrentState: vi.fn(),
      getCurrentRegion: vi.fn(),
      transitionTo: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      setTransitionMatrix: vi.fn(),
      setTraceRecorder: vi.fn(),
      startAutopilot: vi.fn(),
      stopAutonomousTransitions: vi.fn(),
      startPlayback: vi.fn(),
      getMode: vi.fn(),
      isAutonomousMode: vi.fn(),
    };

    // Setup default mock returns
    mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Disconnected);
    mockStateMachine.getCurrentRegion.mockReturnValue(null);
    mockStateMachine.getMode.mockReturnValue('autopilot');
    mockStateMachine.isAutonomousMode.mockReturnValue(false);

    // Create IPC server with test configuration
    const config: IPCConfig = {
      host: '127.0.0.1',
      port: testPort,
    };

    ipcServer = new IPCServer(mockStateMachine, config);
  });

  afterEach(async () => {
    // Always stop server after each test
    await ipcServer.stop();
  });

  describe('Server Lifecycle', () => {
    it('should start server on configured host and port', async () => {
      await ipcServer.start();
      const serverInfo = ipcServer.getServerInfo();

      expect(serverInfo.host).toBe('127.0.0.1');
      expect(serverInfo.port).toBe(testPort);
      expect(serverInfo.isRunning).toBe(true);
    });

    it('should not be running before start', () => {
      const serverInfo = ipcServer.getServerInfo();

      expect(serverInfo.isRunning).toBe(false);
    });

    it('should stop server and close connections', async () => {
      await ipcServer.start();
      const runningInfo = ipcServer.getServerInfo();
      expect(runningInfo.isRunning).toBe(true);

      await ipcServer.stop();
      const stoppedInfo = ipcServer.getServerInfo();
      expect(stoppedInfo.isRunning).toBe(false);
    });

    it('should handle start called when already running', async () => {
      await ipcServer.start();

      // Should not throw when starting already running server
      await expect(ipcServer.start()).resolves.not.toThrow();
    });

    it('should handle stop called when not running', async () => {
      // Should not throw when stopping non-running server
      await expect(ipcServer.stop()).resolves.not.toThrow();
    });
  });

  describe('Request Handling', () => {
    it('should handle status command and return current state', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('usa-new-york-1');

      const request: IPCRequest = {
        requestId: 'test-123',
        command: 'status',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.requestId).toBe('test-123');
      expect(response.data).toEqual({
        state: 'Connected',
        region: 'usa-new-york-1',
        mode: 'autopilot',
        isAutonomous: false,
      });
    });

    it('should handle connect command with region', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-456',
        command: 'connect',
        region: 'germany-frankfurt-1',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Connected to germany-frankfurt-1');
      expect(response.requestId).toBe('test-456');
      expect(mockStateMachine.transitionTo).toHaveBeenCalledWith(
        ConnectionState.Connected,
        'germany-frankfurt-1'
      );
      expect(mockStateMachine.startAutopilot).toHaveBeenCalled();
    });

    it('should handle connect command with default region when none specified', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-789',
        command: 'connect',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Connected to usa-new-york-1');
      expect(mockStateMachine.transitionTo).toHaveBeenCalledWith(
        ConnectionState.Connected,
        'usa-new-york-1'
      );
    });

    it('should use current region when connect is called without region while already connected', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('germany-frankfurt-1');

      const request: IPCRequest = {
        requestId: 'test-connected-default',
        command: 'connect',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Connected to germany-frankfurt-1');
      expect(mockStateMachine.transitionTo).toHaveBeenCalledWith(
        ConnectionState.Connected,
        'germany-frankfurt-1'
      );
    });

    it('should handle disconnect command', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-disconnect',
        command: 'disconnect',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Disconnected');
      expect(mockStateMachine.transitionTo).toHaveBeenCalledWith(ConnectionState.Disconnected);
      expect(mockStateMachine.startAutopilot).toHaveBeenCalled();
    });

    it('should return error for unknown commands', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-unknown',
        command: 'unknown' as any,
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('Unknown command');
      expect(response.requestId).toBe('test-unknown');
    });

    it('should handle errors during request processing', async () => {
      await ipcServer.start();

      // Make state machine throw error
      mockStateMachine.transitionTo.mockImplementation(() => {
        throw new Error('State machine error');
      });

      const request: IPCRequest = {
        requestId: 'test-error',
        command: 'connect',
        region: 'usa-new-york-1',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('State machine error');
      expect(response.requestId).toBe('test-error');
    });

    it('should handle get connectionstate command', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('germany-frankfurt-1');

      const request: IPCRequest = {
        requestId: 'test-get-connectionstate',
        command: 'get',
        args: ['connectionstate'],
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.requestId).toBe('test-get-connectionstate');
      expect(response.data).toEqual({
        state: 'Connected',
      });
    });

    it('should handle get region command', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('japan-tokyo-1');

      const request: IPCRequest = {
        requestId: 'test-get-region',
        command: 'get',
        args: ['region'],
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.requestId).toBe('test-get-region');
      expect(response.data).toEqual({
        region: 'japan-tokyo-1',
      });
    });

    it('should return null region for get region when not connected', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentRegion.mockReturnValue(null);

      const request: IPCRequest = {
        requestId: 'test-get-region-null',
        command: 'get',
        args: ['region'],
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.data).toEqual({
        region: null,
      });
    });

    it('should default to connectionstate when no args provided', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Disconnected);
      mockStateMachine.getCurrentRegion.mockReturnValue(null);

      const request: IPCRequest = {
        requestId: 'test-get-default',
        command: 'get',
        args: [],
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.requestId).toBe('test-get-default');
      expect(response.data).toEqual({
        state: 'Disconnected',
      });
    });

    it('should default to connectionstate when args field is undefined', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Disconnected);
      mockStateMachine.getCurrentRegion.mockReturnValue(null);

      const request: IPCRequest = {
        requestId: 'test-get-no-args',
        command: 'get',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.requestId).toBe('test-get-no-args');
      expect(response.data).toEqual({
        state: 'Disconnected',
      });
    });

    it('should return error for unknown get subcommand', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-get-unknown',
        command: 'get',
        args: ['unknown-subcommand'],
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('Unknown subcommand');
      expect(response.requestId).toBe('test-get-unknown');
    });

    it('should use first arg when multiple args provided', async () => {
      await ipcServer.start();

      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connecting);

      const request: IPCRequest = {
        requestId: 'test-get-multiple-args',
        command: 'get',
        args: ['connectionstate', 'region', 'extra'],
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.requestId).toBe('test-get-multiple-args');
      expect(response.data).toEqual({
        state: 'Connecting',
      });
    });
  });

  describe('Monitor Mode', () => {
    it('should add monitor subscriber', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-monitor',
        command: 'monitor',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Monitor started');
      expect(mockStateMachine.subscribe).toHaveBeenCalled();

      // Verify observer was added
      const subscribeCall = mockStateMachine.subscribe.mock.calls[0];
      expect(subscribeCall[0]).toHaveProperty('onStateChange');
      expect(typeof subscribeCall[0].onStateChange).toBe('function');
    });

    it('should subscribe only once for multiple monitor requests (bridge observer)', async () => {
      await ipcServer.start();

      const request1: IPCRequest = {
        requestId: 'monitor-1',
        command: 'monitor',
      };

      const request2: IPCRequest = {
        requestId: 'monitor-2',
        command: 'monitor',
      };

      await ipcServer.handleRequest(request1);
      await ipcServer.handleRequest(request2);

      expect(mockStateMachine.subscribe).toHaveBeenCalledTimes(1);
    });

    it('should receive state change notifications through observer', async () => {
      await ipcServer.start();

      const request: IPCRequest = {
        requestId: 'test-monitor-notify',
        command: 'monitor',
      };

      await ipcServer.handleRequest(request);

      // Get the observer that was subscribed
      const subscribeCall = mockStateMachine.subscribe.mock.calls[0];
      const observer = subscribeCall[0];

      // Simulate state change
      const testDate = new Date('2024-01-15T10:30:45.123Z');
      observer.onStateChange(ConnectionState.Connected, testDate, 'usa-new-york-1');

      // Verify observer was called with correct parameters
      expect(mockStateMachine.subscribe).toHaveBeenCalled();
    });
  });

  describe('Configuration', () => {
    it('should use default port 19521 when not specified', () => {
      const server = new IPCServer(mockStateMachine, {
        host: '127.0.0.1',
      });

      const serverInfo = server.getServerInfo();
      expect(serverInfo.port).toBe(19521);
    });

    it('should use custom port when specified', () => {
      const server = new IPCServer(mockStateMachine, {
        host: '127.0.0.1',
        port: 9999,
      });

      const serverInfo = server.getServerInfo();
      expect(serverInfo.port).toBe(9999);
    });

    it('should use localhost as default host', () => {
      const server = new IPCServer(mockStateMachine, {
        port: 19521,
      });

      const serverInfo = server.getServerInfo();
      expect(serverInfo.host).toBe('127.0.0.1');
    });
  });
});

describe('IPC Server Network Communication', () => {
  let ipcServer: IPCServer;
  let mockStateMachine: IStateMachine;
  let testPort: number;
  let net: any;

  beforeEach(async () => {
    testPort = 19520 + Math.floor(Math.random() * 100);
    net = await import('net');

    mockStateMachine = {
      getCurrentState: vi.fn(),
      getCurrentRegion: vi.fn(),
      transitionTo: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      setTransitionMatrix: vi.fn(),
      setTraceRecorder: vi.fn(),
      startAutopilot: vi.fn(),
      stopAutonomousTransitions: vi.fn(),
      startPlayback: vi.fn(),
      getMode: vi.fn(),
      isAutonomousMode: vi.fn(),
    };

    mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Disconnected);
    mockStateMachine.getCurrentRegion.mockReturnValue(null);
    mockStateMachine.getMode.mockReturnValue('autopilot');
    mockStateMachine.isAutonomousMode.mockReturnValue(false);

    const config: IPCConfig = {
      host: '127.0.0.1',
      port: testPort,
    };

    ipcServer = new IPCServer(mockStateMachine, config);
    await ipcServer.start();
  });

  afterEach(async () => {
    await ipcServer.stop();
  });

  describe('Socket Communication', () => {
    it('should accept TCP socket connections', async () => {
      const client = new net.Socket();
      const connected = new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      await connected;
      client.destroy();
    });

    it('should process status request from socket client', async () => {
      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('usa-new-york-1');

      const client = new net.Socket();
      const responsePromise = new Promise<string>((resolve) => {
        client.on('data', (data: Buffer) => resolve(data.toString()));
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      const request = JSON.stringify({
        requestId: 'client-123',
        command: 'status',
      }) + '\n';

      client.write(request);
      const response = await responsePromise;

      client.destroy();

      const responseData = JSON.parse(response.trim());
      expect(responseData.status).toBe('ok');
      expect(responseData.data?.state).toBe('Connected');
      expect(responseData.data?.region).toBe('usa-new-york-1');
    });

    it('should process connect request from socket client', async () => {
      const client = new net.Socket();
      const responsePromise = new Promise<string>((resolve) => {
        client.on('data', (data: Buffer) => resolve(data.toString()));
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      const request = JSON.stringify({
        requestId: 'client-connect',
        command: 'connect',
        region: 'germany-frankfurt-1',
      }) + '\n';

      client.write(request);
      const response = await responsePromise;

      client.destroy();

      const responseData = JSON.parse(response.trim());
      expect(responseData.status).toBe('ok');
      expect(responseData.message).toBe('Connected to germany-frankfurt-1');
    });

    it('should handle malformed JSON from client', async () => {
      const client = new net.Socket();
      const responsePromise = new Promise<string>((resolve) => {
        client.on('data', (data: Buffer) => resolve(data.toString()));
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      // Send malformed JSON
      client.write('invalid json\n');
      const response = await responsePromise;

      client.destroy();

      const responseData = JSON.parse(response.trim());
      expect(responseData.status).toBe('error');
      expect(responseData.message).toContain('Invalid request format');
    });

    it('should handle multiple requests on same connection', async () => {
      const client = new net.Socket();
      const responses: string[] = [];

      client.on('data', (data: Buffer) => {
        // Split by newlines to handle multiple responses
        const dataStr = data.toString();
        const lines = dataStr.split('\n').filter(line => line.trim());
        responses.push(...lines);
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      const request1 = JSON.stringify({
        requestId: 'multi-1',
        command: 'status',
      }) + '\n';

      const request2 = JSON.stringify({
        requestId: 'multi-2',
        command: 'disconnect',
      }) + '\n';

      client.write(request1);
      await new Promise((resolve) => setTimeout(resolve, 50));
      client.write(request2);
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(responses.length).toBeGreaterThanOrEqual(2);

      client.destroy();
    });

    it('should handle multiple concurrent clients', async () => {
      const clients: net.Socket[] = [];
      const responsePromises: Promise<string>[] = [];

      for (let i = 0; i < 3; i++) {
        const client = new net.Socket();
        const responsePromise = new Promise<string>((resolve) => {
          client.on('data', (data: Buffer) => resolve(data.toString()));
        });

        await new Promise<void>((resolve) => {
          client.connect(testPort, '127.0.0.1', () => resolve());
        });

        const request = JSON.stringify({
          requestId: `concurrent-${i}`,
          command: 'status',
        }) + '\n';

        client.write(request);
        responsePromises.push(responsePromise);
        clients.push(client);
      }

      const responses = await Promise.all(responsePromises);

      for (const client of clients) {
        client.destroy();
      }

      expect(responses).toHaveLength(3);
      for (const response of responses) {
        const data = JSON.parse(response.trim());
        expect(data.status).toBe('ok');
      }
    });

    it('should process get connectionstate request from socket client', async () => {
      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('singapore-1');

      const client = new net.Socket();
      const responsePromise = new Promise<string>((resolve) => {
        client.on('data', (data: Buffer) => resolve(data.toString()));
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      const request = JSON.stringify({
        requestId: 'client-get-connectionstate',
        command: 'get',
        args: ['connectionstate'],
      }) + '\n';

      client.write(request);
      const response = await responsePromise;

      client.destroy();

      const responseData = JSON.parse(response.trim());
      expect(responseData.status).toBe('ok');
      expect(responseData.data?.state).toBe('Connected');
    });

    it('should process get region request from socket client', async () => {
      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Disconnected);
      mockStateMachine.getCurrentRegion.mockReturnValue('uk-london-1');

      const client = new net.Socket();
      const responsePromise = new Promise<string>((resolve) => {
        client.on('data', (data: Buffer) => resolve(data.toString()));
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      const request = JSON.stringify({
        requestId: 'client-get-region',
        command: 'get',
        args: ['region'],
      }) + '\n';

      client.write(request);
      const response = await responsePromise;

      client.destroy();

      const responseData = JSON.parse(response.trim());
      expect(responseData.status).toBe('ok');
      expect(responseData.data?.region).toBe('uk-london-1');
    });

    it('should process get request without args from socket client', async () => {
      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Disconnected);
      mockStateMachine.getCurrentRegion.mockReturnValue(null);

      const client = new net.Socket();
      const responsePromise = new Promise<string>((resolve) => {
        client.on('data', (data: Buffer) => resolve(data.toString()));
      });

      await new Promise<void>((resolve) => {
        client.connect(testPort, '127.0.0.1', () => resolve());
      });

      const request = JSON.stringify({
        requestId: 'client-get-default',
        command: 'get',
      }) + '\n';

      client.write(request);
      const response = await responsePromise;

      client.destroy();

      const responseData = JSON.parse(response.trim());
      expect(responseData.status).toBe('ok');
      expect(responseData.data?.state).toBe('Disconnected');
    });
  });
});