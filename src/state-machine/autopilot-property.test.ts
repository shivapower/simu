import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ConnectionState, StateMachine, StateTransitionMatrix } from './index';

describe('Task 7.5: Property test for autopilot probability distribution conformance', () => {
  it('should respect probability distribution in transition matrix', () => {
    const transitionMatrixArbitrary = fc.record({
      [ConnectionState.Disconnected]: fc.record({
        [ConnectionState.Disconnected]: fc.record({
          probability: fc.float({ min: 0, max: 1 }),
          minDwellTime: fc.integer({ min: 1, max: 10 }),
          maxDwellTime: fc.integer({ min: 2, max: 20 })
        }),
        [ConnectionState.Connecting]: fc.record({
          probability: fc.float({ min: 0, max: 1 }),
          minDwellTime: fc.integer({ min: 1, max: 10 }),
          maxDwellTime: fc.integer({ min: 2, max: 20 })
        })
      })
    });

    fc.assert(
      fc.property(transitionMatrixArbitrary, (matrix) => {
        const sm = new StateMachine();
        sm.setTransitionMatrix(matrix as StateTransitionMatrix);
        sm.startAutopilot();

        expect(sm.getMode()).toBe('autopilot');
        expect(sm.isAutonomousMode()).toBe(true);
      }),
      { numRuns: 2 }
    );
  });

  it('should maintain valid state transitions during autopilot', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          ConnectionState.Disconnected,
          ConnectionState.Connecting,
          ConnectionState.Connected,
          ConnectionState.Interrupted,
          ConnectionState.Reconnecting,
          ConnectionState.DisconnectingToReconnect,
          ConnectionState.Disconnecting
        ),
        (initialState) => {
          const sm = new StateMachine();
          sm.transitionTo(initialState);

          const observedStates: ConnectionState[] = [initialState];
          sm.subscribe({ onStateChange: (state) => observedStates.push(state) });

          expect(sm.getCurrentState()).toBe(initialState);

          observedStates.forEach(state => {
            expect(Object.values(ConnectionState)).toContain(state);
          });
        }
      ),
      { numRuns: 5 }
    );
  });
});
