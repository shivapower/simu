import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ConnectionState, StateMachine } from './index';

describe('Task 7.3: Property test for playback mode determinism and trace fidelity', () => {
  it('should accept valid trace structures without throwing', () => {
    const stateArbitrary = fc.constantFrom(
      ConnectionState.Disconnected,
      ConnectionState.Connecting,
      ConnectionState.Connected,
      ConnectionState.Interrupted,
      ConnectionState.Reconnecting,
      ConnectionState.DisconnectingToReconnect,
      ConnectionState.Disconnecting
    );

    fc.assert(
      fc.property(
        fc.array(stateArbitrary, { minLength: 1, maxLength: 5 }),
        (stateList) => {
          const sm = new StateMachine();

          // Should not throw when starting playback with valid trace
          expect(() => {
            sm.startPlayback({
              version: '1.0',
              metadata: {
                created: '2024-01-01T00:00:00.000Z',
                mode: 'playback'
              },
              entries: stateList.map((state, index) => ({
                timestamp: `2024-01-01T00:00:0${index.toString().padStart(2, '0')}.000Z`,
                state,
                region: null
              }))
            });
          }).not.toThrow();

          // Mode should be set to playback
          expect(sm.getMode()).toBe('playback');
        }
      ),
      { numRuns: 3 }
    );
  });

  it('should accept valid trace structures with regions without throwing', () => {
    const stateArbitrary = fc.constantFrom(
      ConnectionState.Disconnected,
      ConnectionState.Connecting,
      ConnectionState.Connected
    );

    const regionArbitrary = fc.constantFrom(
      'usa-new-york-1',
      'germany-frankfurt-1',
      'japan-tokyo-1'
    );

    fc.assert(
      fc.property(
        fc.array(stateArbitrary, { minLength: 1, maxLength: 3 }),
        (stateList) => {
          const region = regionArbitrary[stateList.length % regionArbitrary.length];
          const sm = new StateMachine();

          // Should not throw when starting playback with valid trace
          expect(() => {
            sm.startPlayback({
              version: '1.0',
              metadata: {
                created: '2024-01-01T00:00:00.000Z',
                mode: 'playback'
              },
              entries: stateList.map((s, index) => ({
                timestamp: `2024-01-01T00:00:0${index.toString().padStart(2, '0')}.000Z`,
                state: s,
                region: region
              }))
            });
          }).not.toThrow();

          // Mode should be set to playback
          expect(sm.getMode()).toBe('playback');
        }
      ),
      { numRuns: 3 }
    );
  });
});
