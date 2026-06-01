import { describe, it, expect, beforeEach } from 'vitest';
import { TraceManager, TraceEntry } from './index.js';
import { ConnectionState } from '../state-machine/index.js';

describe('TraceManager IO Operations', () => {
  let traceManager: TraceManager;

  beforeEach(() => {
    traceManager = new TraceManager();
  });

  describe('saveTrace', () => {
    it('should save trace to a JSON file', async () => {
      const fs = await import('fs/promises');
      const filepath = './test-trace-save.json';

      traceManager.recordEntry({
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Connecting,
        region: 'germany-frankfurt-1'
      });

      traceManager.recordEntry({
        timestamp: '2026-05-09T13:00:03.200Z',
        state: ConnectionState.Connected,
        region: 'germany-frankfurt-1'
      });

      await traceManager.saveTrace(filepath);

      const fileContent = await fs.readFile(filepath, 'utf-8');
      const savedTrace = JSON.parse(fileContent);

      expect(savedTrace.version).toBe('1.0');
      expect(savedTrace.metadata).toBeDefined();
      expect(savedTrace.entries).toHaveLength(2);
      expect(savedTrace.entries[0].state).toBe(ConnectionState.Connecting);
      expect(savedTrace.entries[1].state).toBe(ConnectionState.Connected);

      await fs.unlink(filepath);
    });

    it('should throw error for permission denied', async () => {
      const filepath = '/root/trace.json';

      traceManager.recordEntry({
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Connected,
        region: 'usa-new-york-1'
      });

      await expect(traceManager.saveTrace(filepath)).rejects.toThrow(/Permission denied|Failed to save trace/);
    });

    it('should throw error for invalid directory path', async () => {
      const filepath = '/nonexistent/directory/trace.json';

      traceManager.recordEntry({
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Connected,
        region: 'usa-new-york-1'
      });

      await expect(traceManager.saveTrace(filepath)).rejects.toThrow(/Directory not found|Failed to save trace/);
    });
  });

  describe('loadTrace', () => {
    it('should load a valid trace file', async () => {
      const fs = await import('fs/promises');
      const filepath = './test-trace-load.json';

      const traceData = {
        version: '1.0',
        metadata: {
          created: '2026-05-09T13:00:00Z',
          mode: 'autopilot' as const
        },
        entries: [
          {
            timestamp: '2026-05-09T13:00:01.500Z',
            state: ConnectionState.Connecting,
            region: 'germany-frankfurt-1'
          },
          {
            timestamp: '2026-05-09T13:00:03.200Z',
            state: ConnectionState.Connected,
            region: 'germany-frankfurt-1'
          }
        ]
      };

      await fs.writeFile(filepath, JSON.stringify(traceData, null, 2), 'utf-8');

      const loadedTrace = await traceManager.loadTrace(filepath);

      expect(loadedTrace.version).toBe('1.0');
      expect(loadedTrace.metadata.mode).toBe('autopilot');
      expect(loadedTrace.entries).toHaveLength(2);
      expect(loadedTrace.entries[0].state).toBe(ConnectionState.Connecting);
      expect(loadedTrace.entries[1].state).toBe(ConnectionState.Connected);

      await fs.unlink(filepath);
    });

    it('should load trace with null region', async () => {
      const fs = await import('fs/promises');
      const filepath = './test-trace-null-region.json';

      const traceData = {
        version: '1.0',
        metadata: {
          created: '2026-05-09T13:00:00Z',
          mode: 'playback' as const
        },
        entries: [
          {
            timestamp: '2026-05-09T13:00:01.500Z',
            state: ConnectionState.Disconnected,
            region: null
          }
        ]
      };

      await fs.writeFile(filepath, JSON.stringify(traceData), 'utf-8');

      const loadedTrace = await traceManager.loadTrace(filepath);

      expect(loadedTrace.entries[0].region).toBeNull();

      await fs.unlink(filepath);
    });

    it('should throw error for file not found', async () => {
      const filepath = './nonexistent-trace.json';

      await expect(traceManager.loadTrace(filepath)).rejects.toThrow('Error: Trace file not found: ./nonexistent-trace.json');
    });

    it('should throw error for malformed JSON', async () => {
      const fs = await import('fs/promises');
      const filepath = './test-trace-malformed.json';

      await fs.writeFile(filepath, '{ invalid json }', 'utf-8');

      await expect(traceManager.loadTrace(filepath)).rejects.toThrow('Error: Failed to parse trace file: Invalid JSON');

      await fs.unlink(filepath);
    });

    it('should throw error for missing version field', async () => {
      const fs = await import('fs/promises');
      const filepath = './test-trace-no-version.json';

      const traceData = {
        metadata: { created: '2026-05-09T13:00:00Z', mode: 'autopilot' },
        entries: []
      };

      await fs.writeFile(filepath, JSON.stringify(traceData), 'utf-8');

      await expect(traceManager.loadTrace(filepath)).rejects.toThrow("Error: Trace file missing required field 'version'");

      await fs.unlink(filepath);
    });

    it('should throw error for unsupported version', async () => {
      const fs = await import('fs/promises');
      const filepath = './test-trace-wrong-version.json';

      const traceData = {
        version: '2.0',
        metadata: { created: '2026-05-09T13:00:00Z', mode: 'autopilot' },
        entries: []
      };

      await fs.writeFile(filepath, JSON.stringify(traceData), 'utf-8');

      await expect(traceManager.loadTrace(filepath)).rejects.toThrow('Error: Trace file version 2.0 not supported (current version: 1.0)');

      await fs.unlink(filepath);
    });
  });
});
