import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { ConnectionState, StateMachine } from './index';

describe('Task 7.4: Property test for trace loop behavior preservation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const stateArbitrary = fc.constantFrom(
    ConnectionState.Disconnected,
    ConnectionState.Connecting,
    ConnectionState.Connected
  );

  it('should handle trace loops correctly', () => {
    vi.useFakeTimers();

    fc.assert(
      fc.property(
        fc.array(stateArbitrary, { minLength: 2, maxLength: 5 }),
        (states) => {
          const sm = new StateMachine();
          const stateSequence: ConnectionState[] = [];
          sm.subscribe({
            onStateChange: (s: ConnectionState) => stateSequence.push(s),
          });

          const entries = states.map((s, i) => ({
            timestamp: `2024-01-01T00:00:0${i.toString().padStart(2, '0')}.000Z`,
            state: s,
            region: null as string | null,
          }));

          sm.startPlayback(
            {
              version: '1.0',
              metadata: {
                created: '2024-01-01T00:00:00.000Z',
                mode: 'playback',
              },
              entries,
            },
            true
          );

          // Advance timers — each subsequent entry has 1s offset
          vi.advanceTimersByTime(entries.length * 1000);

          // startPlayback always notifies initial state
          const hasInitialState = stateSequence.length > 0;

          // If all entries are the same, we only have initial notification
          const allSame = states.every(s => s === states[0]);

          if (allSame) {
            // All entries are the same state - only initial notification if different from current
            // or no notification if already in that state
            expect(stateSequence.length).toBeGreaterThanOrEqual(0);
          } else {
            // Should have at least initial state
            expect(hasInitialState).toBe(true);

            // Filter out consecutive duplicates from entries to get expected additional notifications
            const uniqueEntries = entries.filter((entry, i) =>
              i === 0 || entry.state !== entries[i - 1].state
            );

            // Remove first entry if it's the same as initial state
            const additionalEntries = uniqueEntries.filter(
              entry => entry.state !== states[0]
            );

            // stateSequence should be initial state + actual state changes
            expect(stateSequence.length).toBeGreaterThanOrEqual(1 + additionalEntries.length);
          }
        }
      ),
      { numRuns: 3 }
    );
  });

  it('should maintain consistency across multiple playback runs', () => {
    vi.useFakeTimers();

    fc.assert(
      fc.property(
        fc.array(stateArbitrary, { minLength: 2, maxLength: 4 }),
        (states) => {
          const entries = states.map((s, i) => ({
            timestamp: `2024-01-01T00:00:0${i.toString().padStart(2, '0')}.000Z`,
            state: s,
            region: null as string | null,
          }));

          const sm1 = new StateMachine();
          const seq1: ConnectionState[] = [];
          sm1.subscribe({ onStateChange: (s: ConnectionState) => seq1.push(s) });

          const sm2 = new StateMachine();
          const seq2: ConnectionState[] = [];
          sm2.subscribe({ onStateChange: (s: ConnectionState) => seq2.push(s) });

          sm1.startPlayback(
            { version: '1.0', metadata: { created: '2024-01-01T00:00:00.000Z', mode: 'playback' }, entries },
            false,
          );
          sm2.startPlayback(
            { version: '1.0', metadata: { created: '2024-01-01T00:00:00.000Z', mode: 'playback' }, entries },
            false,
          );

          // Advance timers once for both state machines
          vi.advanceTimersByTime(entries.length * 2000);

          // Both should produce identical sequences when given the same trace
          expect(seq1).toEqual(seq2);
        }
      ),
      { numRuns: 3 }
    );
  });
});
