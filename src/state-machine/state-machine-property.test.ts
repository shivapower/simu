import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ConnectionState, IStateObserver, StateMachine } from './index';

describe('Task 2.3: Property test for state machine single-state invariant', () => {
  it('should maintain exactly one active state across random operation sequences', () => {
    const connectionStateArbitrary = fc.constantFrom(
      ConnectionState.Disconnected,
      ConnectionState.Connecting,
      ConnectionState.Connected,
      ConnectionState.Interrupted,
      ConnectionState.Reconnecting,
      ConnectionState.DisconnectingToReconnect,
      ConnectionState.Disconnecting
    );

    const regionArbitrary = fc.constantFrom(
      'usa-new-york-1',
      'germany-frankfurt-1',
      'japan-tokyo-1',
      'uk-london-1',
      'singapore-1'
    );

    const operationArbitrary = fc.oneof(
      fc.record({
        type: fc.constant('transition' as const),
        state: connectionStateArbitrary
      }),
      fc.record({
        type: fc.constant('connect' as const),
        region: regionArbitrary
      }),
      fc.record({
        type: fc.constant('disconnect' as const)
      })
    );

    fc.assert(
      fc.property(
        fc.array(operationArbitrary, { minLength: 1, maxLength: 100 }),
        (operations) => {
          const stateMachine = new StateMachine();

          const initialState = stateMachine.getCurrentState();
          expect(initialState).toBeDefined();
          expect(initialState).not.toBeNull();
          expect(Object.values(ConnectionState)).toContain(initialState);

          operations.forEach((op) => {
            switch (op.type) {
              case 'transition':
                stateMachine.transitionTo(op.state);
                break;
              case 'connect':
                stateMachine.transitionTo(ConnectionState.Connected, op.region);
                break;
              case 'disconnect':
                stateMachine.transitionTo(ConnectionState.Disconnected);
                break;
            }

            const currentState = stateMachine.getCurrentState();

            expect(currentState).toBeDefined();
            expect(currentState).not.toBeNull();
            expect(Object.values(ConnectionState)).toContain(currentState);
            expect(typeof currentState).toBe('string');

            const matchingStates = Object.values(ConnectionState).filter(
              state => state === currentState
            );
            expect(matchingStates.length).toBe(1);
          });
        }
      ),
      { numRuns: 5 }
    );
  });

  it('should maintain single-state invariant with observer notifications', () => {
    const connectionStateArbitrary = fc.constantFrom(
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
        fc.array(connectionStateArbitrary, { minLength: 1, maxLength: 50 }),
        (states) => {
          const stateMachine = new StateMachine();
          const observedStates: ConnectionState[] = [];

          const observer: IStateObserver = {
            onStateChange: (state: ConnectionState) => {
              observedStates.push(state);
              expect(state).toBeDefined();
              expect(Object.values(ConnectionState)).toContain(state);
            }
          };

          stateMachine.subscribe(observer);

          // Filter to only actual state changes (self-transitions don't notify)
          const uniqueStates: ConnectionState[] = [];
          let lastState: ConnectionState = stateMachine.getCurrentState(); // Start with initial state

          states.forEach(state => {
            stateMachine.transitionTo(state);
            expect(stateMachine.getCurrentState()).toBe(state);

            // Track unique state transitions
            if (state !== lastState) {
              uniqueStates.push(state);
              lastState = state;
            }
          });

          // Observer should only be notified for actual state changes
          expect(observedStates.length).toBe(uniqueStates.length);

          uniqueStates.forEach((state, index) => {
            expect(observedStates[index]).toBe(state);
          });
        }
      ),
      { numRuns: 5 }
    );
  });

  it('should maintain single-state invariant with region updates', () => {
    const connectionStateArbitrary = fc.constantFrom(
      ConnectionState.Disconnected,
      ConnectionState.Connecting,
      ConnectionState.Connected,
      ConnectionState.Interrupted,
      ConnectionState.Reconnecting,
      ConnectionState.DisconnectingToReconnect,
      ConnectionState.Disconnecting
    );

    const regionArbitrary = fc.option(
      fc.constantFrom(
        'usa-new-york-1',
        'germany-frankfurt-1',
        'japan-tokyo-1',
        'uk-london-1',
        'singapore-1'
      ),
      { nil: undefined }
    );

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            state: connectionStateArbitrary,
            region: regionArbitrary
          }),
          { minLength: 1, maxLength: 50 }
        ),
        (transitions) => {
          const stateMachine = new StateMachine();

          transitions.forEach(({ state, region }) => {
            if (region !== undefined) {
              stateMachine.transitionTo(state, region);
            } else {
              stateMachine.transitionTo(state);
            }

            const currentState = stateMachine.getCurrentState();
            expect(currentState).toBeDefined();
            expect(currentState).not.toBeNull();
            expect(Object.values(ConnectionState)).toContain(currentState);
            expect(currentState).toBe(state);

            const currentRegion = stateMachine.getCurrentRegion();
            expect(currentRegion === null || typeof currentRegion === 'string').toBe(true);
          });
        }
      ),
      { numRuns: 5 }
    );
  });
});
