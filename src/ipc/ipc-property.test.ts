/**
 * Property-based tests for IPC using fast-check
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { IPCServer, IPCRequest, IPCResponse } from '../ipc/index.js';
import { StateMachine, ConnectionState } from '../state-machine/index.js';
import { TraceManager } from '../trace/index.js';
import { IPCClient } from '../ipc/index.js';

describe('IPC Property-based Tests', () => {
  let ipcServer: IPCServer;
  let stateMachine: StateMachine;
  let traceManager: TraceManager;

  beforeEach(async () => {
    // Initialize components
    stateMachine = new StateMachine();
    traceManager = new TraceManager();

    // Create IPC server with unique port for each test
    ipcServer = new IPCServer(stateMachine, { port: 19521 }, traceManager);
  });

  afterEach(async () => {
    await ipcServer.stop();
  });

  describe('Request round-trip preserves data', () => {
    it('should preserve requestId in response', async () => {
      await fc.assert(
        fc.asyncProperty(fc.uuid(), async (requestId) => {
          const request: IPCRequest = {
            requestId,
            command: 'status',
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.requestId).toBe(requestId);
        }),
        { numRuns: 3 } // Limited runs for CI
      );
    });

    it('should preserve region in connect request', async () => {
      const validRegions = [
        'usa-new-york-1',
        'germany-frankfurt-1',
        'japan-tokyo-1',
        'uk-london-1',
        'singapore-1',
      ] as const;

      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...validRegions), async (region) => {
          const request: IPCRequest = {
            requestId: 'test-id',
            command: 'connect',
            region,
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('ok');
          if (response.message) {
            expect(response.message).toContain(region);
          }
        }),
        { numRuns: 3 }
      );
    });
  });

  describe('Status command invariants', () => {
    it('should always return current state and mode', async () => {
      await fc.assert(
        fc.asyncProperty(fc.uuid(), async (requestId) => {
          // Set up initial state
          stateMachine.transitionTo(ConnectionState.Disconnected);

          const request: IPCRequest = {
            requestId,
            command: 'status',
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('ok');
          expect(response.data).toBeDefined();
          expect(typeof response.data).toBe('object');

          const data = response.data as any;
          expect(data.state).toBeDefined();
          expect(typeof data.state).toBe('string');
          expect(data.mode).toBeDefined();
          expect(typeof data.mode).toBe('string');
          expect(typeof data.isAutonomous).toBe('boolean');
        }),
        { numRuns: 3 }
      );
    });

    it('should not modify state machine state', async () => {
      await fc.assert(
        fc.asyncProperty(fc.uuid(), async (requestId) => {
          const initialState = stateMachine.getCurrentState();
          const initialRegion = stateMachine.getCurrentRegion();

          const request: IPCRequest = {
            requestId,
            command: 'status',
          };

          await ipcServer.handleRequest(request);

          const finalState = stateMachine.getCurrentState();
          const finalRegion = stateMachine.getCurrentRegion();

          expect(finalState).toBe(initialState);
          expect(finalRegion).toBe(initialRegion);
        }),
        { numRuns: 3 }
      );
    });
  });

  describe('Connect/Disconnect state transitions', () => {
    // Helper function for tests
    function validRegions() {
      return [
        'usa-new-york-1',
        'germany-frankfurt-1',
        'japan-tokyo-1',
        'uk-london-1',
        'singapore-1',
      ] as const;
    }

    it('should transition to Connected state on connect', async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...validRegions()), async (region) => {
          // Start from Disconnected state
          stateMachine.transitionTo(ConnectionState.Disconnected);

          const request: IPCRequest = {
            requestId: 'test-id',
            command: 'connect',
            region,
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('ok');
          expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
          expect(stateMachine.getCurrentRegion()).toBe(region);
        }),
        { numRuns: 3 }
      );
    });

    it('should transition to Disconnected state on disconnect', async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...validRegions()), async (region) => {
          // Start from Connected state
          stateMachine.transitionTo(ConnectionState.Connected, region);

          const request: IPCRequest = {
            requestId: 'test-id',
            command: 'disconnect',
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('ok');
          expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
          expect(stateMachine.getCurrentRegion()).toBeNull();
        }),
        { numRuns: 3 }
      );
    });
  });

  describe('Error response consistency', () => {
    it('should return error status for invalid regions', async () => {
      await fc.assert(
        fc.asyncProperty(fc.string({ minLength: 1 }), async (region) => {
          const validRegions = [
            'usa-new-york-1',
            'germany-frankfurt-1',
            'japan-tokyo-1',
            'uk-london-1',
            'singapore-1',
          ];

          // Skip valid regions
          if (validRegions.includes(region as any)) {
            return;
          }

          const request: IPCRequest = {
            requestId: 'test-id',
            command: 'connect',
            region,
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('error');
          expect(response.message).toBeDefined();
          expect(response.requestId).toBe('test-id');
        }),
        { numRuns: 3 }
      );
    });

    it('should return error for unknown commands', async () => {
      await fc.assert(
        fc.asyncProperty(fc.string({ minLength: 1 }), async (command) => {
          const validCommands = ['status', 'connect', 'disconnect', 'monitor', 'save-trace', 'load-trace'];

          // Skip valid commands
          if (validCommands.includes(command as any)) {
            return;
          }

          const request = {
            requestId: 'test-id',
            command: command as any,
          } as IPCRequest;

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('error');
          expect(response.message).toBeDefined();
          expect(response.requestId).toBe('test-id');
        }),
        { numRuns: 3 }
      );
    });
  });

  describe('Trace management invariants', () => {
    it('should handle save-trace with valid filepaths', async () => {
      await fc.assert(
        fc.asyncProperty(fc.string({ minLength: 1 }), async (filepath) => {
          // Create fresh instances for each iteration
          const testStateMachine = new StateMachine();
          const testTraceManager = new TraceManager();
          const testIPCServer = new IPCServer(testStateMachine, { port: 19521 }, testTraceManager);

          // Mock saveTrace to avoid file I/O
          const mockSaveTrace = vi.spyOn(testTraceManager, 'saveTrace').mockResolvedValue(undefined);

          const request: IPCRequest = {
            requestId: 'test-id',
            command: 'save-trace',
            filepath,
          };

          const response = await testIPCServer.handleRequest(request);

          expect(response.status).toBe('ok');
          expect(mockSaveTrace).toHaveBeenCalledWith(filepath);

          mockSaveTrace.mockRestore();
          await testIPCServer.stop();
        }),
        { numRuns: 3 }
      );
    });

    it('should reject save-trace without filepath', async () => {
      await fc.assert(
        fc.asyncProperty(fc.uuid(), async (requestId) => {
          const request: IPCRequest = {
            requestId,
            command: 'save-trace',
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('error');
          expect(response.message).toContain('filepath');
        }),
        { numRuns: 3 }
      );
    });

    it('should reject load-trace without filepath', async () => {
      await fc.assert(
        fc.asyncProperty(fc.uuid(), async (requestId) => {
          const request: IPCRequest = {
            requestId,
            command: 'load-trace',
          };

          const response = await ipcServer.handleRequest(request);

          expect(response.status).toBe('error');
          expect(response.message).toContain('filepath');
        }),
        { numRuns: 3 }
      );
    });
  });

  describe('Concurrent request handling', () => {
    it('should handle multiple concurrent status requests', async () => {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 2, max: 5 }), async (count) => {
          const requests = Array.from({ length: count }, (_, i) =>
            ipcServer.handleRequest({
              requestId: `test-id-${i}`,
              command: 'status',
            })
          );

          const responses = await Promise.all(requests);

          expect(responses).toHaveLength(count);
          responses.forEach(response => {
            expect(response.status).toBe('ok');
            expect(response.data).toBeDefined();
          });
        }),
        { numRuns: 3 }
      );
    });
  });
});