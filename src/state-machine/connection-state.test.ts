import { describe, it, expect } from 'vitest';
import { ConnectionState, TransitionParams, StateTransitionMatrix, IStateMachine, IStateObserver } from './index';
import { VALID_TRANSITION_MATRIX } from './test-helpers';

describe('Task 2.1: ConnectionState enum and state machine interfaces', () => {
  describe('ConnectionState enum', () => {
    it('should have exactly 7 states', () => {
      const states = Object.values(ConnectionState);
      expect(states).toHaveLength(7);
    });

    it('should include all required states', () => {
      expect(ConnectionState.Disconnected).toBe('Disconnected');
      expect(ConnectionState.Connecting).toBe('Connecting');
      expect(ConnectionState.Connected).toBe('Connected');
      expect(ConnectionState.Interrupted).toBe('Interrupted');
      expect(ConnectionState.Reconnecting).toBe('Reconnecting');
      expect(ConnectionState.DisconnectingToReconnect).toBe('DisconnectingToReconnect');
      expect(ConnectionState.Disconnecting).toBe('Disconnecting');
    });
  });

  describe('TransitionParams interface', () => {
    it('should accept valid transition parameters', () => {
      const params: TransitionParams = {
        probability: 0.5,
        minDwellTime: 1,
        maxDwellTime: 10
      };

      expect(params.probability).toBe(0.5);
      expect(params.minDwellTime).toBe(1);
      expect(params.maxDwellTime).toBe(10);
    });
  });

  describe('StateTransitionMatrix type', () => {
    it('should accept a valid 7x7 transition matrix', () => {
      const matrix: StateTransitionMatrix = VALID_TRANSITION_MATRIX;

      expect(Object.keys(matrix)).toHaveLength(7);
      Object.values(matrix).forEach(transitions => {
        expect(Object.keys(transitions)).toHaveLength(7);
      });
    });
  });

  describe('IStateObserver interface', () => {
    it('should accept a valid observer implementation', () => {
      const observer: IStateObserver = {
        onStateChange: (state: ConnectionState, timestamp: Date, region: string | null) => {
          expect(state).toBeDefined();
          expect(timestamp).toBeInstanceOf(Date);
        }
      };

      observer.onStateChange(ConnectionState.Connected, new Date(), 'usa-new-york-1');
    });
  });

  describe('IStateMachine interface', () => {
    it('should define all required methods', () => {
      const mockStateMachine: IStateMachine = {
        getCurrentState: () => ConnectionState.Disconnected,
        getCurrentRegion: () => null,
        transitionTo: (state: ConnectionState) => {},
        subscribe: (observer: IStateObserver) => {},
        unsubscribe: (observer: IStateObserver) => {}
      };

      expect(mockStateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
      expect(mockStateMachine.getCurrentRegion()).toBeNull();
      expect(() => mockStateMachine.transitionTo(ConnectionState.Connected)).not.toThrow();
      expect(() => mockStateMachine.subscribe({
        onStateChange: () => {}
      })).not.toThrow();
      expect(() => mockStateMachine.unsubscribe({
        onStateChange: () => {}
      })).not.toThrow();
    });
  });
});
