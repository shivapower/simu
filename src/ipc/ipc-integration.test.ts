/**
 * Integration tests for IPC client-server communication
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IPCServer, IPCClient, IPCRequest, MonitorEvent } from '../ipc/index.js';
import { StateMachine, ConnectionState } from '../state-machine/index.js';
import { TraceManager } from '../trace/index.js';
import * as net from 'net';

describe('IPC Integration Tests', () => {
  let ipcServer: IPCServer;
  let ipcClient: IPCClient;
  let stateMachine: StateMachine;
  let traceManager: TraceManager;
  let testPort: number;

  beforeEach(async () => {
    // Generate unique port for each test to avoid conflicts
    testPort = 19520 + Math.floor(Math.random() * 100);

    // Initialize components
    stateMachine = new StateMachine();
    traceManager = new TraceManager();
    stateMachine.setTraceRecorder((entry) => {
      traceManager.recordEntry(entry);
    });

    // Create IPC server
    ipcServer = new IPCServer(stateMachine, { port: testPort }, traceManager);
    await ipcServer.start();

    // Create IPC client
    ipcClient = new IPCClient({ port: testPort, timeout: 5000 });
  });

  afterEach(async () => {
    // Disconnect client
    if (ipcClient.getClientInfo().isConnected) {
      await ipcClient.disconnect();
    }

    // Stop server
    await ipcServer.stop();
  });

  describe('End-to-end command flow', () => {
    it('should handle status command through full client-server flow', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'status',
      });

      expect(response.status).toBe('ok');
      expect(response.data).toBeDefined();
      expect(response.requestId).toBeDefined();

      const data = response.data as any;
      expect(data.state).toBeDefined();
      expect(data.mode).toBeDefined();
    });

    it('should handle connect command through full client-server flow', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'germany-frankfurt-1',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toContain('germany-frankfurt-1');
    });

    it('should handle disconnect command through full client-server flow', async () => {
      // First connect
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'disconnect',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toContain('Disconnected');
    });

    it('should handle error responses through full client-server flow', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'invalid-region',
      });

      expect(response.status).toBe('error');
      expect(response.message).toContain('Invalid region');
    });
  });

  describe('Multiple concurrent clients', () => {
    it('should handle multiple clients simultaneously', async () => {
      const clients: IPCClient[] = [];
      const responses: any[] = [];

      // Create multiple clients
      for (let i = 0; i < 3; i++) {
        const client = new IPCClient({ port: testPort, timeout: 5000 });
        await client.connect();
        clients.push(client);

        const response = await client.sendRequest({
          requestId: `client-${i}`,
          command: 'status',
        });
        responses.push(response);
      }

      // All clients should get successful responses
      expect(responses).toHaveLength(3);
      responses.forEach(response => {
        expect(response.status).toBe('ok');
      });

      // Disconnect all clients
      for (const client of clients) {
        await client.disconnect();
      }
    });

    it('should handle concurrent requests from same client', async () => {
      await ipcClient.connect();

      const requests = [
        ipcClient.sendRequest({
          requestId: 'req-1',
          command: 'status',
        }),
        ipcClient.sendRequest({
          requestId: 'req-2',
          command: 'status',
        }),
        ipcClient.sendRequest({
          requestId: 'req-3',
          command: 'status',
        }),
      ];

      const responses = await Promise.all(requests);

      expect(responses).toHaveLength(3);
      responses.forEach(response => {
        expect(response.status).toBe('ok');
        expect(response.data).toBeDefined();
      });

      // Verify all request IDs are unique
      const requestIds = responses.map(r => r.requestId);
      const uniqueIds = new Set(requestIds);
      expect(uniqueIds.size).toBe(3);
    });
  });

  describe('Monitor streaming with state changes', () => {
    it('should stream monitor events to client', async () => {
      await ipcClient.connect();

      // Subscribe to monitor events
      const monitorEvents: MonitorEvent[] = [];
      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        monitorEvents.push(event);
      });

      // Start monitoring
      const monitorResponse = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'monitor',
      });

      expect(monitorResponse.status).toBe('ok');

      // Make some state changes
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      // Wait a bit for events to propagate
      await new Promise(resolve => setTimeout(resolve, 100));

      // Verify monitor events were received
      expect(monitorEvents.length).toBeGreaterThan(0);

      // Event should have required fields
      const event = monitorEvents[0];
      expect(event.timestamp).toBeDefined();
      expect(event.state).toBeDefined();
      expect(event.region).toBeDefined();

      unsubscribe();
    });

    it('should handle monitor with multiple clients', async () => {
      const clients: IPCClient[] = [];
      const eventCounts: number[] = [];

      // Create multiple clients
      for (let i = 0; i < 2; i++) {
        const client = new IPCClient({ port: testPort, timeout: 5000 });
        await client.connect();

        const events: MonitorEvent[] = [];
        const unsubscribe = client.onMonitorEvent((event) => {
          events.push(event);
        });

        // Start monitoring
        await client.sendRequest({
          requestId: `monitor-${i}`,
          command: 'monitor',
        });

        clients.push({ client, unsubscribe, events });
      }

      // Make a state change
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');

      // Wait for events to propagate
      await new Promise(resolve => setTimeout(resolve, 200));

      // Each client: initial snapshot + exactly one Connected event (no N² duplicates)
      clients.forEach(({ events }) => {
        expect(events.length).toBeGreaterThan(0);
        const connectedEvents = events.filter((e) => e.state === 'Connected');
        expect(connectedEvents.length).toBe(1);
      });

      // Cleanup
      for (const { client, unsubscribe } of clients) {
        unsubscribe();
        await client.disconnect();
      }
    });

    it('should not duplicate events when monitor is sent twice on one connection', async () => {
      await ipcClient.connect();

      const monitorEvents: MonitorEvent[] = [];
      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        monitorEvents.push(event);
      });

      await ipcClient.sendRequest({
        requestId: 'monitor-a',
        command: 'monitor',
      });
      const countAfterFirst = monitorEvents.length;

      await ipcClient.sendRequest({
        requestId: 'monitor-b',
        command: 'monitor',
      });
      const countAfterSecond = monitorEvents.length;
      expect(countAfterSecond - countAfterFirst).toBe(1);

      stateMachine.transitionTo(ConnectionState.Connected, 'japan-tokyo-1');
      await new Promise((resolve) => setTimeout(resolve, 100));

      const connectedEvents = monitorEvents.filter((e) => e.state === 'Connected');
      expect(connectedEvents.length).toBe(1);

      unsubscribe();
    });

    it('should unsubscribe monitor bridge when last monitor client disconnects', async () => {
      const subscribeSpy = vi.spyOn(stateMachine, 'subscribe');
      const unsubscribeSpy = vi.spyOn(stateMachine, 'unsubscribe');

      await ipcClient.connect();
      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'monitor',
      });

      expect(subscribeSpy).toHaveBeenCalledTimes(1);

      await ipcClient.disconnect();

      expect(unsubscribeSpy).toHaveBeenCalledTimes(1);

      subscribeSpy.mockRestore();
      unsubscribeSpy.mockRestore();
    });

    it('should unsubscribe monitor bridge when IPC server stops', async () => {
      const unsubscribeSpy = vi.spyOn(stateMachine, 'unsubscribe');

      await ipcClient.connect();
      await ipcClient.sendRequest({
        requestId: 'monitor-stop',
        command: 'monitor',
      });

      await ipcServer.stop();

      expect(unsubscribeSpy).toHaveBeenCalled();

      unsubscribeSpy.mockRestore();
    });
  });

  describe('Connection lifecycle', () => {
    it('should handle client disconnect gracefully', async () => {
      await ipcClient.connect();

      // Send a request
      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'status',
      });

      expect(response.status).toBe('ok');

      // Disconnect
      await ipcClient.disconnect();

      // Verify client is disconnected
      expect(ipcClient.getClientInfo().isConnected).toBe(false);

      // Should not be able to send requests after disconnect
      await expect(
        ipcClient.sendRequest({
          requestId: ipcClient.generateRequestId(),
          command: 'status',
        })
      ).rejects.toThrow('Not connected to server');
    });

    it('should handle server restart', async () => {
      await ipcClient.connect();

      // Send a request
      const response1 = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'status',
      });

      expect(response1.status).toBe('ok');

      // Disconnect client
      await ipcClient.disconnect();

      // Stop server
      await ipcServer.stop();

      // Restart server
      await ipcServer.start();

      // Reconnect client
      await ipcClient.connect();

      // Send another request
      const response2 = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'status',
      });

      expect(response2.status).toBe('ok');
    });
  });

  describe('Error handling and resilience', () => {
    it('should handle malformed JSON requests', async () => {
      await ipcClient.connect();

      // Create a raw socket connection to send malformed data
      const rawSocket = net.connect(testPort, '127.0.0.1');

      // Send malformed JSON
      rawSocket.write('{"invalid": json}\n');

      // Server should not crash
      await new Promise(resolve => setTimeout(resolve, 100));

      // Verify server is still running
      expect(ipcServer.getServerInfo().isRunning).toBe(true);

      rawSocket.end();
    });

    it('should handle connection timeouts', async () => {
      const client = new IPCClient({
        port: 9999, // Non-existent port
        timeout: 100,
      });

      await expect(client.connect()).rejects.toThrow();

      // After failed connection, client should not be usable
      await expect(
        client.sendRequest({
          requestId: client.generateRequestId(),
          command: 'status',
        })
      ).rejects.toThrow();
    });

    it('should handle request timeouts', async () => {
      await ipcClient.connect();

      const slowClient = new IPCClient({ port: testPort, timeout: 100 });
      await slowClient.connect();

      // This should timeout quickly if server doesn't respond
      // (but our server responds quickly, so this test mainly verifies timeout mechanism exists)
      const response = await slowClient.sendRequest({
        requestId: slowClient.generateRequestId(),
        command: 'status',
      });

      expect(response.status).toBe('ok');

      await slowClient.disconnect();
    });
  });

  describe('CLI connect trace and monitor', () => {
    it('should record connect and disconnect in trace via IPC', async () => {
      await ipcClient.connect();

      const connectResponse = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'germany-frankfurt-1',
      });
      expect(connectResponse.status).toBe('ok');

      const disconnectResponse = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'disconnect',
      });
      expect(disconnectResponse.status).toBe('ok');

      const entries = traceManager.getEntries();
      expect(entries.some(
        (entry) => entry.state === ConnectionState.Connected && entry.region === 'germany-frankfurt-1'
      )).toBe(true);
      expect(entries.some(
        (entry) => entry.state === ConnectionState.Disconnected
      )).toBe(true);
      const disconnectedEntry = entries.find(
        (entry) => entry.state === ConnectionState.Disconnected
      );
      expect(disconnectedEntry?.region).toBeNull();
    });

    it('should return null region in status after disconnect', async () => {
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      await ipcClient.connect();

      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'disconnect',
      });

      const statusResponse = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'status',
      });

      expect(statusResponse.status).toBe('ok');
      const data = statusResponse.data as { state: string; region: string | null };
      expect(data.state).toBe('Disconnected');
      expect(data.region).toBeNull();
    });

    it('should return null region for get region when disconnected', async () => {
      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'get',
        args: ['region'],
      });

      expect(response.status).toBe('ok');
      expect((response.data as { region: string | null }).region).toBeNull();
    });

    it('should record and stream monitor events when Connected region changes', async () => {
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      const entriesBefore = traceManager.getEntries().length;

      await ipcClient.connect();

      const monitorEvents: MonitorEvent[] = [];
      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        monitorEvents.push(event);
      });

      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'monitor',
      });

      const initialMonitorCount = monitorEvents.length;

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'japan-tokyo-1',
      });
      expect(response.status).toBe('ok');

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(traceManager.getEntries().length).toBe(entriesBefore + 1);
      expect(traceManager.getEntries().at(-1)).toMatchObject({
        state: ConnectionState.Connected,
        region: 'japan-tokyo-1',
      });

      const regionSwitchEvents = monitorEvents.slice(initialMonitorCount).filter(
        (event) => event.state === ConnectionState.Connected && event.region === 'japan-tokyo-1'
      );
      expect(regionSwitchEvents.length).toBeGreaterThan(0);

      unsubscribe();
    });

    it('should not record trace or monitor events for same-region connect while connected', async () => {
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      const entriesBefore = traceManager.getEntries().length;

      await ipcClient.connect();

      const monitorEvents: MonitorEvent[] = [];
      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        monitorEvents.push(event);
      });

      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'monitor',
      });

      const eventsBeforeConnect = monitorEvents.length;

      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'germany-frankfurt-1',
      });

      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
      });

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(traceManager.getEntries().length).toBe(entriesBefore);
      expect(monitorEvents.length).toBe(eventsBeforeConnect);

      unsubscribe();
    });

    it('should not add trace entries for invalid connect region', async () => {
      const entriesBefore = traceManager.getEntries().length;

      await ipcClient.connect();

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'invalid-region',
      });

      expect(response.status).toBe('error');
      expect(traceManager.getEntries().length).toBe(entriesBefore);
    });

    it('should record trace and notify monitor when connect changes region during playback', async () => {
      vi.useFakeTimers();

      stateMachine.startPlayback({
        version: '1.0',
        metadata: {
          created: '2024-01-01T00:00:00.000Z',
          mode: 'playback',
        },
        entries: [
          {
            timestamp: '2024-01-01T00:00:10.000Z',
            state: ConnectionState.Connected,
            region: 'germany-frankfurt-1',
          },
          {
            timestamp: '2024-01-01T00:01:00.000Z',
            state: ConnectionState.Interrupted,
            region: 'germany-frankfurt-1',
          },
        ],
      }, false);

      vi.advanceTimersByTime(0);
      vi.useRealTimers();

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
      expect(stateMachine.getCurrentRegion()).toBe('germany-frankfurt-1');
      expect(stateMachine.getMode()).toBe('playback');

      const entriesBefore = traceManager.getEntries().length;

      await ipcClient.connect();

      const monitorEvents: MonitorEvent[] = [];
      const unsubscribe = ipcClient.onMonitorEvent((event) => {
        monitorEvents.push(event);
      });

      await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'monitor',
      });

      const eventsBeforeConnect = monitorEvents.length;

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'connect',
        region: 'japan-tokyo-1',
      });
      expect(response.status).toBe('ok');

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(stateMachine.getMode()).toBe('autopilot');
      expect(traceManager.getEntries().length).toBe(entriesBefore + 1);
      expect(traceManager.getEntries().at(-1)).toMatchObject({
        state: ConnectionState.Connected,
        region: 'japan-tokyo-1',
      });

      const regionSwitchEvents = monitorEvents.slice(eventsBeforeConnect).filter(
        (event) => event.state === ConnectionState.Connected && event.region === 'japan-tokyo-1'
      );
      expect(regionSwitchEvents.length).toBeGreaterThan(0);

      unsubscribe();
    });
  });

  describe('Trace management integration', () => {
    it('should handle save-trace command', async () => {
      await ipcClient.connect();

      // Record some trace entries
      traceManager.recordEntry({
        timestamp: new Date().toISOString(),
        state: ConnectionState.Connected,
        region: 'usa-new-york-1',
      });

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'save-trace',
        filepath: '/tmp/test-trace.json',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toContain('saved');
    });

    it('should handle load-trace command', async () => {
      await ipcClient.connect();

      // Mock loadTrace to return a trace
      vi.spyOn(traceManager, 'loadTrace').mockResolvedValueOnce([
        {
          timestamp: '2024-01-15T10:30:00.000Z',
          state: ConnectionState.Disconnected,
          region: null,
        },
      ]);

      const response = await ipcClient.sendRequest({
        requestId: ipcClient.generateRequestId(),
        command: 'load-trace',
        filepath: '/tmp/test-trace.json',
      });

      expect(response.status).toBe('ok');
      expect(response.message).toContain('loaded');
    });
  });
});