import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConnectionState, StateTransitionMatrix, IStateObserver, StateMachine } from './index';

describe('Task 6.2: Integrate TransitionEngine with StateMachine', () => {
  let stateMachine: StateMachine;
  let transitionMatrix: StateTransitionMatrix;

  beforeEach(() => {
    stateMachine = new StateMachine();
    vi.useFakeTimers();

    transitionMatrix = {
      [ConnectionState.Disconnected]: {
        [ConnectionState.Disconnected]: { probability: 0.5, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.5, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.Connecting]: {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.Connected]: {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.8, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.1, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.1, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.Interrupted]: {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.Reconnecting]: {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.DisconnectingToReconnect]: {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.Disconnecting]: {
        [ConnectionState.Disconnected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      }
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('setTransitionMatrix()', () => {
    it('should set the transition matrix', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      expect(() => stateMachine.scheduleNextTransition()).not.toThrow();
    });
  });

  describe('setTraceRecorder()', () => {
    it('should set the trace recorder callback', () => {
      const recorder = vi.fn();
      stateMachine.setTraceRecorder(recorder);

      // Use deterministic matrix with guaranteed state change from Disconnected
      const deterministicMatrix: StateTransitionMatrix = {
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connected]: transitionMatrix[ConnectionState.Connected],
        [ConnectionState.Interrupted]: transitionMatrix[ConnectionState.Interrupted],
        [ConnectionState.Reconnecting]: transitionMatrix[ConnectionState.Reconnecting],
        [ConnectionState.DisconnectingToReconnect]: transitionMatrix[ConnectionState.DisconnectingToReconnect],
        [ConnectionState.Disconnecting]: transitionMatrix[ConnectionState.Disconnecting]
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);

      expect(recorder).toHaveBeenCalled();
    });
  });

  describe('scheduleNextTransition()', () => {
    it('should schedule a transition after dwell time', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);

      const initialState = stateMachine.getCurrentState();
      expect(initialState).toBe(ConnectionState.Disconnected);

      stateMachine.scheduleNextTransition();

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);

      vi.advanceTimersByTime(2000);

      const newState = stateMachine.getCurrentState();
      expect([ConnectionState.Disconnected, ConnectionState.Connecting]).toContain(newState);
    });

    it('should emit stateChange events on transitions', () => {
      // Use deterministic matrix with guaranteed state change from Disconnected
      const deterministicMatrix: StateTransitionMatrix = {
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connected]: transitionMatrix[ConnectionState.Connected],
        [ConnectionState.Interrupted]: transitionMatrix[ConnectionState.Interrupted],
        [ConnectionState.Reconnecting]: transitionMatrix[ConnectionState.Reconnecting],
        [ConnectionState.DisconnectingToReconnect]: transitionMatrix[ConnectionState.DisconnectingToReconnect],
        [ConnectionState.Disconnecting]: transitionMatrix[ConnectionState.Disconnecting]
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);

      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);

      expect(observer.onStateChange).toHaveBeenCalled();
    });

    it('should record transitions to TraceManager when configured', () => {
      const recorder = vi.fn();

      // Use deterministic matrix with guaranteed state change from Disconnected
      const deterministicMatrix: StateTransitionMatrix = {
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connected]: transitionMatrix[ConnectionState.Connected],
        [ConnectionState.Interrupted]: transitionMatrix[ConnectionState.Interrupted],
        [ConnectionState.Reconnecting]: transitionMatrix[ConnectionState.Reconnecting],
        [ConnectionState.DisconnectingToReconnect]: transitionMatrix[ConnectionState.DisconnectingToReconnect],
        [ConnectionState.Disconnecting]: transitionMatrix[ConnectionState.Disconnecting]
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);
      stateMachine.setTraceRecorder(recorder);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);

      expect(recorder).toHaveBeenCalledTimes(1);
      const recorded = recorder.mock.calls[0][0];
      expect(recorded).toHaveProperty('timestamp');
      expect(recorded).toHaveProperty('state');
      // Region may be null (Disconnected) or a valid region (connection states)
      if (recorded.state === 'Connecting' || recorded.state === 'Connected' ||
          recorded.state === 'Reconnecting' || recorded.state === 'DisconnectingToReconnect') {
        expect(recorded.region).toMatch(/^(usa-new-york-1|germany-frankfurt-1|japan-tokyo-1|uk-london-1|singapore-1)$/);
      } else {
        expect(recorded.region).toBeNull();
      }
    });

    it('should create an autonomous transition loop', () => {
      // Use a deterministic matrix with guaranteed state changes
      const deterministicMatrix: StateTransitionMatrix = {
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Interrupted]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Reconnecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.DisconnectingToReconnect]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Disconnecting]: {
          [ConnectionState.Disconnected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        }
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);

      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);
      const firstCallCount = observer.onStateChange.mock.calls.length;
      expect(firstCallCount).toBeGreaterThanOrEqual(1);

      vi.advanceTimersByTime(2000);
      const secondCallCount = observer.onStateChange.mock.calls.length;
      expect(secondCallCount).toBeGreaterThan(firstCallCount);

      vi.advanceTimersByTime(2000);
      const thirdCallCount = observer.onStateChange.mock.calls.length;
      expect(thirdCallCount).toBeGreaterThan(secondCallCount);

      expect(stateMachine.isAutonomousMode()).toBe(true);
    });

    it('should not schedule transitions without a transition matrix', () => {
      stateMachine.scheduleNextTransition();
      expect(stateMachine.isAutonomousMode()).toBe(false);
    });

    it('should use correct dwell time range from transition matrix', () => {
      const testMatrix: StateTransitionMatrix = {
        ...transitionMatrix,
        [ConnectionState.Disconnected]: {
          ...transitionMatrix[ConnectionState.Disconnected],
          [ConnectionState.Disconnected]: { probability: 1.0, minDwellTime: 5, maxDwellTime: 10 }
        }
      };

      stateMachine.setTransitionMatrix(testMatrix);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(4000);
      expect(stateMachine.isAutonomousMode()).toBe(true);

      vi.advanceTimersByTime(7000);
      expect(stateMachine.isAutonomousMode()).toBe(true);
    });

    it('should select next state based on probabilities', () => {
      const deterministicMatrix: StateTransitionMatrix = {
        ...transitionMatrix,
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        }
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connecting);
    });

    it('should include region in trace recordings', () => {
      const recorder = vi.fn();

      // Use a matrix with guaranteed state change
      const deterministicMatrix: StateTransitionMatrix = {
        [ConnectionState.Connected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Interrupted]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Disconnected]: transitionMatrix[ConnectionState.Disconnected],
        [ConnectionState.Connecting]: transitionMatrix[ConnectionState.Connecting],
        [ConnectionState.Reconnecting]: transitionMatrix[ConnectionState.Reconnecting],
        [ConnectionState.DisconnectingToReconnect]: transitionMatrix[ConnectionState.DisconnectingToReconnect],
        [ConnectionState.Disconnecting]: transitionMatrix[ConnectionState.Disconnecting]
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);
      stateMachine.setTraceRecorder(recorder);

      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);

      expect(recorder).toHaveBeenCalledWith({
        timestamp: expect.any(String),
        state: expect.any(String),
        region: 'usa-new-york-1'
      });
    });

    it('should record ISO8601 timestamps', () => {
      const recorder = vi.fn();

      // Use a matrix with guaranteed state change from Disconnected
      const deterministicMatrix: StateTransitionMatrix = {
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
        },
        [ConnectionState.Connected]: transitionMatrix[ConnectionState.Connected],
        [ConnectionState.Interrupted]: transitionMatrix[ConnectionState.Interrupted],
        [ConnectionState.Reconnecting]: transitionMatrix[ConnectionState.Reconnecting],
        [ConnectionState.DisconnectingToReconnect]: transitionMatrix[ConnectionState.DisconnectingToReconnect],
        [ConnectionState.Disconnecting]: transitionMatrix[ConnectionState.Disconnecting]
      };

      stateMachine.setTransitionMatrix(deterministicMatrix);
      stateMachine.setTraceRecorder(recorder);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);

      const call = recorder.mock.calls[0][0];
      const timestamp = call.timestamp;

      expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

      const date = new Date(timestamp);
      expect(date.getTime()).not.toBeNaN();
    });
  });

  describe('stopAutonomousTransitions()', () => {
    it('should stop the autonomous transition loop', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);

      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.scheduleNextTransition();

      stateMachine.stopAutonomousTransitions();

      vi.advanceTimersByTime(5000);

      expect(observer.onStateChange).not.toHaveBeenCalled();
    });

    it('should mark autonomous mode as inactive', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.scheduleNextTransition();

      expect(stateMachine.isAutonomousMode()).toBe(true);

      stateMachine.stopAutonomousTransitions();

      expect(stateMachine.isAutonomousMode()).toBe(false);
    });

    it('should be safe to call when not in autonomous mode', () => {
      expect(() => stateMachine.stopAutonomousTransitions()).not.toThrow();
      expect(stateMachine.isAutonomousMode()).toBe(false);
    });
  });

  describe('isAutonomousMode()', () => {
    it('should return false initially', () => {
      expect(stateMachine.isAutonomousMode()).toBe(false);
    });

    it('should return true when autonomous transitions are scheduled', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.scheduleNextTransition();

      expect(stateMachine.isAutonomousMode()).toBe(true);
    });

    it('should return false after stopping autonomous transitions', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.scheduleNextTransition();
      stateMachine.stopAutonomousTransitions();

      expect(stateMachine.isAutonomousMode()).toBe(false);
    });

    it('should remain true during autonomous loop', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.scheduleNextTransition();

      vi.advanceTimersByTime(2000);
      expect(stateMachine.isAutonomousMode()).toBe(true);

      vi.advanceTimersByTime(2000);
      expect(stateMachine.isAutonomousMode()).toBe(true);
    });
  });

  describe('Integration with CLI commands', () => {
    it('should allow stopping and resuming autonomous transitions', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);

      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);

      stateMachine.scheduleNextTransition();

      stateMachine.stopAutonomousTransitions();
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      stateMachine.scheduleNextTransition();

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
      expect(stateMachine.getCurrentRegion()).toBe('usa-new-york-1');

      expect(stateMachine.isAutonomousMode()).toBe(true);

      vi.advanceTimersByTime(2000);
      expect(observer.onStateChange).toHaveBeenCalled();
    });

    it('should handle connect command during autonomous operation', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.scheduleNextTransition();

      stateMachine.stopAutonomousTransitions();
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.scheduleNextTransition();

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
      expect(stateMachine.getCurrentRegion()).toBe('germany-frankfurt-1');
      expect(stateMachine.isAutonomousMode()).toBe(true);
    });

    it('should handle disconnect command during autonomous operation', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      stateMachine.scheduleNextTransition();

      stateMachine.stopAutonomousTransitions();
      stateMachine.transitionTo(ConnectionState.Disconnected);
      stateMachine.scheduleNextTransition();

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
      expect(stateMachine.isAutonomousMode()).toBe(true);
    });
  });

  describe('Edge cases', () => {
    it('should handle rapid start/stop cycles', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);

      for (let i = 0; i < 10; i++) {
        stateMachine.scheduleNextTransition();
        stateMachine.stopAutonomousTransitions();
      }

      expect(stateMachine.isAutonomousMode()).toBe(false);
    });
  });
});
