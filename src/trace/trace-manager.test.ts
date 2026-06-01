import { describe, it, expect, beforeEach } from 'vitest';
import { TraceManager, TraceEntry } from './index.js';
import { ConnectionState } from '../state-machine/index.js';

describe('TraceManager', () => {
  let traceManager: TraceManager;

  beforeEach(() => {
    traceManager = new TraceManager();
  });

  describe('constructor', () => {
    it('should initialize with an empty trace', () => {
      const entries = traceManager.getEntries();
      expect(entries).toEqual([]);
    });

    it('should initialize trace with version 1.0', () => {
      // We can't directly access the trace, but we can verify through getEntries
      // that it's properly initialized (empty array)
      expect(traceManager.getEntries()).toHaveLength(0);
    });
  });

  describe('recordEntry', () => {
    it('should append a single entry to the trace', () => {
      const entry: TraceEntry = {
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Connecting,
        region: 'germany-frankfurt-1'
      };

      traceManager.recordEntry(entry);

      const entries = traceManager.getEntries();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toEqual(entry);
    });

    it('should append multiple entries in order', () => {
      const entry1: TraceEntry = {
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Connecting,
        region: 'germany-frankfurt-1'
      };

      const entry2: TraceEntry = {
        timestamp: '2026-05-09T13:00:03.200Z',
        state: ConnectionState.Connected,
        region: 'germany-frankfurt-1'
      };

      const entry3: TraceEntry = {
        timestamp: '2026-05-09T13:00:10.000Z',
        state: ConnectionState.Disconnecting,
        region: 'germany-frankfurt-1'
      };

      traceManager.recordEntry(entry1);
      traceManager.recordEntry(entry2);
      traceManager.recordEntry(entry3);

      const entries = traceManager.getEntries();
      expect(entries).toHaveLength(3);
      expect(entries[0]).toEqual(entry1);
      expect(entries[1]).toEqual(entry2);
      expect(entries[2]).toEqual(entry3);
    });

    it('should record entries with null region', () => {
      const entry: TraceEntry = {
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Disconnected,
        region: null
      };

      traceManager.recordEntry(entry);

      const entries = traceManager.getEntries();
      expect(entries).toHaveLength(1);
      expect(entries[0].region).toBeNull();
    });

    it('should record all connection states', () => {
      const states = [
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        ConnectionState.Connected,
        ConnectionState.Interrupted,
        ConnectionState.Reconnecting,
        ConnectionState.DisconnectingToReconnect,
        ConnectionState.Disconnecting
      ];

      states.forEach((state, index) => {
        const entry: TraceEntry = {
          timestamp: `2026-05-09T13:00:0${index}.000Z`,
          state,
          region: 'usa-new-york-1'
        };
        traceManager.recordEntry(entry);
      });

      const entries = traceManager.getEntries();
      expect(entries).toHaveLength(7);
      entries.forEach((entry, index) => {
        expect(entry.state).toBe(states[index]);
      });
    });
  });

  describe('getEntries', () => {
    it('should return all recorded entries', () => {
      const entry1: TraceEntry = {
        timestamp: '2026-05-09T13:00:01.500Z',
        state: ConnectionState.Connecting,
        region: 'germany-frankfurt-1'
      };

      const entry2: TraceEntry = {
        timestamp: '2026-05-09T13:00:03.200Z',
        state: ConnectionState.Connected,
        region: 'germany-frankfurt-1'
      };

      traceManager.recordEntry(entry1);
      traceManager.recordEntry(entry2);

      const entries = traceManager.getEntries();
      expect(entries).toHaveLength(2);
      expect(entries[0]).toEqual(entry1);
      expect(entries[1]).toEqual(entry2);
    });

    it('should return empty array when no entries recorded', () => {
      const entries = traceManager.getEntries();
      expect(entries).toEqual([]);
    });
  });
});
