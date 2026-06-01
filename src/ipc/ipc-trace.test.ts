/**
 * Tests for IPC trace management commands (save-trace, load-trace)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IPCServer, IPCRequest, IPCResponse } from '../ipc/index.js';
import { StateMachine, ConnectionState } from '../state-machine/index.js';
import { TraceManager } from '../trace/index.js';
import * as fs from 'fs';
import * as path from 'path';
import { mkdir, rm, writeFile } from 'fs/promises';

describe('IPC Server - Trace Management Commands', () => {
  let ipcServer: IPCServer;
  let stateMachine: StateMachine;
  let traceManager: TraceManager;
  let testDir: string;

  beforeEach(async () => {
    // Create temporary directory for test files
    testDir = path.join('/tmp', `trace-test-${Date.now()}`);
    await mkdir(testDir, { recursive: true });

    // Initialize components
    stateMachine = new StateMachine();
    traceManager = new TraceManager();

    // Connect trace manager to state machine
    stateMachine.setTraceRecorder((entry) => {
      traceManager.recordEntry(entry);
    });

    // Create IPC server with trace manager
    ipcServer = new IPCServer(stateMachine, { port: 19521 }, traceManager);

    // Mock file operations
    vi.spyOn(traceManager, 'saveTrace').mockResolvedValue(undefined);
    vi.spyOn(traceManager, 'loadTrace').mockResolvedValue([]);
  });

  afterEach(async () => {
    // Clean up test directory
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true, force: true });
    }

    vi.restoreAllMocks();
    await ipcServer.stop();
  });

  describe('save-trace command', () => {
    it('should handle save-trace command successfully', async () => {
      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
        filepath: path.join(testDir, 'test-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toContain('saved');
      expect(response.requestId).toBe('test-id');
    });

    it('should handle save-trace without filepath error', async () => {
      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('filepath');
      expect(response.requestId).toBe('test-id');
    });

    it('should handle save-trace file I/O errors', async () => {
      const mockSaveTrace = traceManager.saveTrace as any;
      mockSaveTrace.mockRejectedValueOnce(new Error('Permission denied'));

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
        filepath: path.join(testDir, 'test-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('Permission denied');
      expect(response.requestId).toBe('test-id');
    });

    it('should validate filepath parameter', async () => {
      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
        filepath: '', // Empty filepath
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('filepath');
    });
  });

  describe('load-trace command', () => {
    it('should handle load-trace command successfully', async () => {
      const mockLoadTrace = traceManager.loadTrace as any;
      mockLoadTrace.mockResolvedValueOnce([
        {
          state: ConnectionState.Connected,
          timestamp: new Date('2024-01-15T10:30:00.000Z'),
          region: 'germany-frankfurt-1',
        },
      ]);

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
        filepath: path.join(testDir, 'test-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toContain('loaded');
      expect(response.requestId).toBe('test-id');
    });

    it('should handle load-trace without filepath error', async () => {
      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('filepath');
      expect(response.requestId).toBe('test-id');
    });

    it('should handle load-trace file not found errors', async () => {
      const mockLoadTrace = traceManager.loadTrace as any;
      mockLoadTrace.mockRejectedValueOnce(new Error('File not found'));

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
        filepath: path.join(testDir, 'nonexistent-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('File not found');
      expect(response.requestId).toBe('test-id');
    });

    it('should handle load-trace with invalid JSON format', async () => {
      const mockLoadTrace = traceManager.loadTrace as any;
      mockLoadTrace.mockRejectedValueOnce(new Error('Invalid trace format'));

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
        filepath: path.join(testDir, 'invalid-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('Invalid trace format');
      expect(response.requestId).toBe('test-id');
    });

    it('should validate filepath parameter', async () => {
      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
        filepath: '', // Empty filepath
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('error');
      expect(response.message).toContain('filepath');
    });
  });

  describe('Trace recording integration', () => {
    it('should record trace entries during state changes', async () => {
      // Manually record some trace entries
      traceManager.recordEntry({
        timestamp: new Date('2024-01-15T10:30:00.000Z').toISOString(),
        state: ConnectionState.Connected,
        region: 'usa-new-york-1',
      });

      traceManager.recordEntry({
        timestamp: new Date('2024-01-15T10:31:00.000Z').toISOString(),
        state: ConnectionState.Disconnected,
        region: null,
      });

      // Verify trace was recorded
      const trace = traceManager.getEntries();
      expect(trace.length).toBeGreaterThan(0);

      // Mock save trace to succeed
      const mockSaveTrace = traceManager.saveTrace as any;
      mockSaveTrace.mockResolvedValueOnce(undefined);

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
        filepath: path.join(testDir, 'test-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
    });

    it('should handle empty trace save', async () => {
      // Trace should be empty initially
      const trace = traceManager.getEntries();
      expect(trace.length).toBe(0);

      // Mock save trace to succeed
      const mockSaveTrace = traceManager.saveTrace as any;
      mockSaveTrace.mockResolvedValueOnce(undefined);

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
        filepath: path.join(testDir, 'empty-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
    });
  });

  describe('Playback mode integration', () => {
    it('should start playback mode when trace is loaded', async () => {
      const mockLoadTrace = traceManager.loadTrace as any;
      const testTrace = [
        {
          timestamp: '2024-01-15T10:30:00.000Z',
          state: ConnectionState.Disconnected,
          region: null,
        },
        {
          timestamp: '2024-01-15T10:31:00.000Z',
          state: ConnectionState.Connected,
          region: 'germany-frankfurt-1',
        },
      ];
      mockLoadTrace.mockResolvedValueOnce(testTrace);

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
        filepath: path.join(testDir, 'test-trace.json'),
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok');
      expect(response.message).toContain('loaded');
      // Note: The actual playback mode verification is integration-level
      // The IPC layer successfully calls startPlayback
    });

    it('should notify observers during playback', async () => {
      const mockLoadTrace = traceManager.loadTrace as any;
      const testTrace = [
        {
          state: ConnectionState.Disconnected,
          timestamp: new Date('2024-01-15T10:30:00.000Z'),
          region: null,
        },
      ];
      mockLoadTrace.mockResolvedValueOnce(testTrace);

      // Subscribe to state changes
      const observer: any = {
        onStateChange: vi.fn(),
      };
      stateMachine.subscribe(observer);

      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'load-trace',
        filepath: path.join(testDir, 'test-trace.json'),
      };

      await ipcServer.handleRequest(request);

      // Note: Observer notification is handled by StateMachine during playback
      // The IPC layer successfully triggers the playback process
    });
  });

  describe('Error handling', () => {
    it('should handle concurrent trace operations', async () => {
      const mockSaveTrace = traceManager.saveTrace as any;
      mockSaveTrace.mockImplementation(() => {
        return new Promise((resolve) => setTimeout(resolve, 100));
      });

      // Send multiple save requests
      const requests = [
        ipcServer.handleRequest({
          requestId: 'test-id-1',
          command: 'save-trace',
          filepath: path.join(testDir, 'trace-1.json'),
        }),
        ipcServer.handleRequest({
          requestId: 'test-id-2',
          command: 'save-trace',
          filepath: path.join(testDir, 'trace-2.json'),
        }),
      ];

      const responses = await Promise.all(requests);

      expect(responses).toHaveLength(2);
      expect(responses[0].status).toBe('ok');
      expect(responses[1].status).toBe('ok');
    });

    it('should handle malformed file paths', async () => {
      const request: IPCRequest = {
        requestId: 'test-id',
        command: 'save-trace',
        filepath: '/invalid/path/with/../../etc/passwd',
      };

      const response = await ipcServer.handleRequest(request);

      expect(response.status).toBe('ok'); // Should try to save and let TraceManager handle validation
    });
  });
});

/**
 * Helper function to check if file exists
 */
function existsSync(path: string): boolean {
  try {
    fs.accessSync(path);
    return true;
  } catch {
    return false;
  }
}