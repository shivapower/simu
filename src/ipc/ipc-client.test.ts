import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { IPCClient, IPCConfig } from './index.js';
import * as net from 'net';
import { IPCServer } from './index.js';
import { ConnectionState, IStateMachine } from '../state-machine/index.js';
import { vi } from 'vitest';

describe('IPC Client Core Functionality', () => {
  let ipcClient: IPCClient;
  let ipcServer: IPCServer;
  let mockStateMachine: IStateMachine;
  let testPort: number;

  beforeEach(async () => {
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

    // Create and start server
    const serverConfig = {
      host: '127.0.0.1',
      port: testPort,
    };

    ipcServer = new IPCServer(mockStateMachine, serverConfig);
    await ipcServer.start();

    // Create client
    const clientConfig: IPCConfig = {
      host: '127.0.0.1',
      port: testPort,
    };

    ipcClient = new IPCClient(clientConfig);
  });

  afterEach(async () => {
    await ipcClient.disconnect();
    await ipcServer.stop();
  });

  describe('Client Lifecycle', () => {
    it('should connect to server', async () => {
      await ipcClient.connect();
      const clientInfo = ipcClient.getClientInfo();

      expect(clientInfo.isConnected).toBe(true);
      expect(clientInfo.host).toBe('127.0.0.1');
      expect(clientInfo.port).toBe(testPort);
    });

    it('should disconnect from server', async () => {
      await ipcClient.connect();
      await ipcClient.disconnect();

      const clientInfo = ipcClient.getClientInfo();
      expect(clientInfo.isConnected).toBe(false);
    });

    it('should handle disconnect when not connected', async () => {
      // Should not throw when disconnecting non-connected client
      await expect(ipcClient.disconnect()).resolves.not.toThrow();
    });

    it('should handle connect when already connected', async () => {
      await ipcClient.connect();

      // Should not throw when connecting already connected client
      await expect(ipcClient.connect()).resolves.not.toThrow();
    });

    it('should handle connection errors', async () => {
      const client = new IPCClient({
        host: '127.0.0.1',
        port: 9999, // Invalid port
      });

      await expect(client.connect()).rejects.toThrow();
    });
  });

  describe('Request Handling', () => {
    it('should send status request and receive response', async () => {
      mockStateMachine.getCurrentState.mockReturnValue(ConnectionState.Connected);
      mockStateMachine.getCurrentRegion.mockReturnValue('usa-new-york-1');

      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: 'test-123',
        command: 'status',
      });

      expect(response.status).toBe('ok');
      expect(response.data).toEqual({
        state: 'Connected',
        region: 'usa-new-york-1',
        mode: 'autopilot',
        isAutonomous: false,
      });
    });

    it('should send connect request with region', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: 'test-connect',
        command: 'connect',
        region: 'germany-frankfurt-1',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Connected to germany-frankfurt-1');
    });

    it('should send connect request with default region', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: 'test-connect-default',
        command: 'connect',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Connected to usa-new-york-1');
    });

    it('should send disconnect request', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: 'test-disconnect',
        command: 'disconnect',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toBe('Disconnected');
    });

    it('should handle error responses', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: 'test-error',
        command: 'unknown' as any,
      });

      expect(response.status).toBe('error');
      expect(response.message).toContain('Unknown command');
    });

    it('should generate unique request IDs', async () => {
      await ipcClient.connect();

      const id1 = ipcClient.generateRequestId();
      const id2 = ipcClient.generateRequestId();

      expect(id1).not.toBe(id2);
      expect(typeof id1).toBe('string');
      expect(typeof id2).toBe('string');
    });
  });

  describe('Monitor Mode', () => {
    it('should receive monitor events', async () => {
      await ipcClient.connect();

      const events: any[] = [];

      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        events.push(event);
      });

      // Start monitoring
      await ipcClient.sendRequest({
        requestId: 'test-monitor',
        command: 'monitor',
      });

      // Get the observer that was subscribed
      const subscribeCall = mockStateMachine.subscribe.mock.calls[0];
      const observer = subscribeCall[0];

      // Simulate a state change
      observer.onStateChange(ConnectionState.Connected, new Date(), 'usa-new-york-1');

      // Give time for event to be processed
      await new Promise((resolve) => setTimeout(resolve, 50));

      unsubscribe();

      expect(events.length).toBeGreaterThanOrEqual(2);
      // First event is the initial state (Disconnected)
      expect(events[0].state).toBe('Disconnected');
      // Second event is the state change
      const connectedEvent = events.find(e => e.state === 'Connected');
      expect(connectedEvent).toBeDefined();
      expect(connectedEvent.region).toBe('usa-new-york-1');
    });

    it('should unsubscribe from monitor events', async () => {
      await ipcClient.connect();

      const events: any[] = [];

      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        events.push(event);
      });

      // Start monitoring
      await ipcClient.sendRequest({
        requestId: 'test-monitor-unsub',
        command: 'monitor',
      });

      // Get the observer
      const subscribeCall = mockStateMachine.subscribe.mock.calls[0];
      const observer = subscribeCall[0];

      // Send one event
      observer.onStateChange(ConnectionState.Connected, new Date(), 'usa-new-york-1');
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Unsubscribe
      unsubscribe();

      // Send another event (should not be received)
      observer.onStateChange(ConnectionState.Disconnected, new Date(), null);
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Should have initial state (Disconnected) + one Connected event
      expect(events.length).toBe(2);
      expect(events[0].state).toBe('Disconnected'); // Initial state
      expect(events[1].state).toBe('Connected'); // State change before unsubscribe
      // No third event (Disconnected after unsubscribe)
    });
  });

  describe('Configuration', () => {
    it('should use default port 19521 when not specified', () => {
      const client = new IPCClient({
        host: '127.0.0.1',
      });

      const clientInfo = client.getClientInfo();
      expect(clientInfo.port).toBe(19521);
    });

    it('should use custom port when specified', () => {
      const client = new IPCClient({
        host: '127.0.0.1',
        port: 9999,
      });

      const clientInfo = client.getClientInfo();
      expect(clientInfo.port).toBe(9999);
    });

    it('should use localhost as default host', () => {
      const client = new IPCClient({
        port: 19521,
      });

      const clientInfo = client.getClientInfo();
      expect(clientInfo.host).toBe('127.0.0.1');
    });
  });

  describe('Error Handling', () => {
    it('should handle connection timeout', async () => {
      const client = new IPCClient({
        host: '127.0.0.1',
        port: 9999,
        timeout: 100,
      });

      await expect(client.connect()).rejects.toThrow();
    });

    it('should handle malformed responses', async () => {
      await ipcClient.connect();

      // Manually send malformed data to server
      const socket = new net.Socket();
      await new Promise<void>((resolve) => {
        socket.connect(testPort, '127.0.0.1', () => resolve());
      });

      // Send invalid JSON
      socket.write('invalid json\n');

      // Close socket
      socket.destroy();

      await new Promise((resolve) => setTimeout(resolve, 50));

      // Client should still be connected
      const clientInfo = ipcClient.getClientInfo();
      expect(clientInfo.isConnected).toBe(true);
    });
  });
});

describe('IPC Client Integration', () => {
  let ipcClient: IPCClient;
  let ipcServer: IPCServer;
  let mockStateMachine: IStateMachine;
  let testPort: number;

  beforeEach(async () => {
    testPort = 19520 + Math.floor(Math.random() * 100);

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

    ipcServer = new IPCServer(mockStateMachine, {
      host: '127.0.0.1',
      port: testPort,
    });

    await ipcServer.start();

    ipcClient = new IPCClient({
      host: '127.0.0.1',
      port: testPort,
    });
  });

  afterEach(async () => {
    await ipcClient.disconnect();
    await ipcServer.stop();
  });

  it('should handle full request-response cycle', async () => {
    await ipcClient.connect();

    // Send multiple requests
    const statusResponse1 = await ipcClient.sendRequest({
      requestId: 'cycle-1',
      command: 'status',
    });

    expect(statusResponse1.status).toBe('ok');

    const connectResponse = await ipcClient.sendRequest({
      requestId: 'cycle-2',
      command: 'connect',
      region: 'germany-frankfurt-1',
    });

    expect(connectResponse.status).toBe('ok');

    const statusResponse2 = await ipcClient.sendRequest({
      requestId: 'cycle-3',
      command: 'status',
    });

    expect(statusResponse2.status).toBe('ok');

    const disconnectResponse = await ipcClient.sendRequest({
      requestId: 'cycle-4',
      command: 'disconnect',
    });

    expect(disconnectResponse.status).toBe('ok');

    await ipcClient.disconnect();
  });

  it('should handle concurrent requests', async () => {
    await ipcClient.connect();

    const requests = Array.from({ length: 5 }, (_, i) =>
      ipcClient.sendRequest({
        requestId: `concurrent-${i}`,
        command: 'status',
      })
    );

    const responses = await Promise.all(requests);

    expect(responses).toHaveLength(5);
    for (const response of responses) {
      expect(response.status).toBe('ok');
    }
  });

  it('should reconnect after disconnection', async () => {
    await ipcClient.connect();

    const response1 = await ipcClient.sendRequest({
      requestId: 'reconnect-1',
      command: 'status',
    });

    expect(response1.status).toBe('ok');

    await ipcClient.disconnect();
    await ipcClient.connect();

    const response2 = await ipcClient.sendRequest({
      requestId: 'reconnect-2',
      command: 'status',
    });

    expect(response2.status).toBe('ok');
  });
});