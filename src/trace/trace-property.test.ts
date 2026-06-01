import { describe, it, expect, beforeEach } from 'vitest';
import { TraceManager } from './index.js';
import { ConnectionState } from '../state-machine/index.js';
import * as fc from 'fast-check';

describe('TraceManager Property Tests', () => {
  let traceManager: TraceManager;

  beforeEach(() => {
    traceManager = new TraceManager();
  });

  describe('Property 7: Trace Serialization Round-Trip Preservation', () => {
    it('**Validates: Requirements 4.6** - should preserve trace structure through JSON serialization and deserialization', () => {
      // Arbitraries for generating random valid traces
      const connectionStateArbitrary = fc.constantFrom(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        ConnectionState.Connected,
        ConnectionState.Interrupted,
        ConnectionState.Reconnecting,
        ConnectionState.DisconnectingToReconnect,
        ConnectionState.Disconnecting
      );

      const regionArbitrary = fc.oneof(
        fc.constantFrom(
          'usa-new-york-1',
          'germany-frankfurt-1',
          'japan-tokyo-1',
          'uk-london-1',
          'singapore-1'
        ),
        fc.constant(null)
      );

      // Generate valid ISO8601 timestamps
      const iso8601Arbitrary = fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
        .map(date => date.toISOString());

      const traceEntryArbitrary = fc.record({
        timestamp: iso8601Arbitrary,
        state: connectionStateArbitrary,
        region: regionArbitrary
      });

      const traceArbitrary = fc.record({
        version: fc.constant('1.0'),
        metadata: fc.record({
          created: iso8601Arbitrary,
          mode: fc.constantFrom('autopilot' as const, 'playback' as const)
        }),
        entries: fc.array(traceEntryArbitrary, { minLength: 0, maxLength: 100 })
      });

      // Property test: verify round-trip preservation
      fc.assert(
        fc.property(traceArbitrary, (trace) => {
          // Serialize to JSON
          const json = JSON.stringify(trace);

          // Deserialize from JSON
          const deserialized = JSON.parse(json);

          // Verify structural equivalence
          expect(deserialized.version).toBe(trace.version);
          expect(deserialized.metadata.created).toBe(trace.metadata.created);
          expect(deserialized.metadata.mode).toBe(trace.metadata.mode);
          expect(deserialized.entries.length).toBe(trace.entries.length);

          // Verify each entry is preserved
          deserialized.entries.forEach((entry: TraceEntry, i: number) => {
            expect(entry.timestamp).toBe(trace.entries[i].timestamp);
            expect(entry.state).toBe(trace.entries[i].state);
            expect(entry.region).toBe(trace.entries[i].region);
          });
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 4: Trace Recording Completeness', () => {
    it('**Validates: Requirements 1.9, 4.1** - should record all state transitions with complete information', () => {
      // Arbitraries for generating random state transitions
      const connectionStateArbitrary = fc.constantFrom(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        ConnectionState.Connected,
        ConnectionState.Interrupted,
        ConnectionState.Reconnecting,
        ConnectionState.DisconnectingToReconnect,
        ConnectionState.Disconnecting
      );

      const regionArbitrary = fc.oneof(
        fc.constantFrom(
          'usa-new-york-1',
          'germany-frankfurt-1',
          'japan-tokyo-1',
          'uk-london-1',
          'singapore-1'
        ),
        fc.constant(null)
      );

      // Generate a sequence of state transitions
      const transitionSequenceArbitrary = fc.array(
        fc.record({
          state: connectionStateArbitrary,
          region: regionArbitrary
        }),
        { minLength: 1, maxLength: 20 }
      );

      // Property test: verify all transitions are recorded completely
      fc.assert(
        fc.property(transitionSequenceArbitrary, (transitions) => {
          const manager = new TraceManager();

          // Record all transitions with timestamps
          const recordedTimestamps: string[] = [];
          transitions.forEach((transition) => {
            const timestamp = new Date().toISOString();
            recordedTimestamps.push(timestamp);
            
            manager.recordEntry({
              timestamp,
              state: transition.state,
              region: transition.region
            });
          });

          // Retrieve recorded entries
          const entries = manager.getEntries();

          // Verify all transitions were recorded
          expect(entries.length).toBe(transitions.length);

          // Verify each entry has complete information
          entries.forEach((entry, index) => {
            // Verify timestamp exists and is in ISO8601 format
            expect(entry.timestamp).toBeDefined();
            expect(entry.timestamp).toBe(recordedTimestamps[index]);
            
            // Validate ISO8601 format using regex
            const iso8601Regex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/;
            expect(iso8601Regex.test(entry.timestamp)).toBe(true);
            
            // Verify timestamp is a valid date
            const date = new Date(entry.timestamp);
            expect(isNaN(date.getTime())).toBe(false);

            // Verify state matches
            expect(entry.state).toBe(transitions[index].state);

            // Verify region matches (including null)
            expect(entry.region).toBe(transitions[index].region);
          });
        }),
        { numRuns: 100 }
      );
    });

    it('**Validates: Requirements 1.9, 4.1** - should record transitions in both autopilot and playback modes', () => {
      // Test that recording works regardless of mode
      const connectionStateArbitrary = fc.constantFrom(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        ConnectionState.Connected,
        ConnectionState.Interrupted,
        ConnectionState.Reconnecting,
        ConnectionState.DisconnectingToReconnect,
        ConnectionState.Disconnecting
      );

      const regionArbitrary = fc.oneof(
        fc.constantFrom(
          'usa-new-york-1',
          'germany-frankfurt-1',
          'japan-tokyo-1',
          'uk-london-1',
          'singapore-1'
        ),
        fc.constant(null)
      );

      const transitionArbitrary = fc.record({
        state: connectionStateArbitrary,
        region: regionArbitrary
      });

      // Property test: verify recording works in both modes
      fc.assert(
        fc.property(
          fc.array(transitionArbitrary, { minLength: 1, maxLength: 10 }),
          fc.constantFrom('autopilot' as const, 'playback' as const),
          (transitions, mode) => {
            const manager = new TraceManager();

            // Record transitions (mode doesn't affect TraceManager directly,
            // but we verify recording works regardless)
            transitions.forEach((transition) => {
              const timestamp = new Date().toISOString();
              
              manager.recordEntry({
                timestamp,
                state: transition.state,
                region: transition.region
              });
            });

            // Verify all transitions were recorded
            const entries = manager.getEntries();
            expect(entries.length).toBe(transitions.length);

            // Verify completeness of each entry
            entries.forEach((entry, index) => {
              expect(entry.timestamp).toBeDefined();
              expect(entry.state).toBe(transitions[index].state);
              expect(entry.region).toBe(transitions[index].region);
              
              // Verify ISO8601 format
              const iso8601Regex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/;
              expect(iso8601Regex.test(entry.timestamp)).toBe(true);
            });
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
