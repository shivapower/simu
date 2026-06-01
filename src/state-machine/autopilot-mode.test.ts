import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConnectionState, StateTransitionMatrix, IStateObserver, StateMachine } from './index';

describe('Task 7.1: Implement Autopilot mode', () => {
  let stateMachine: StateMachine;
  let transitionMatrix: StateTransitionMatrix;

  beforeEach(() => {
    stateMachine = new StateMachine();
    vi.useFakeTimers();

    transitionMatrix = {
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('Mode property', () => {
    it('should initialize with autopilot mode', () => {
      expect(stateMachine.getMode()).toBe('autopilot');
    });

    it('should return current mode via getMode()', () => {
      const mode = stateMachine.getMode();
      expect(mode).toBeDefined();
      expect(['autopilot', 'playback']).toContain(mode);
    });
  });

  describe('startAutopilot()', () => {
    it('should set mode to autopilot', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.startAutopilot();
      expect(stateMachine.getMode()).toBe('autopilot');
    });

    it('should start autonomous transitions', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      expect(stateMachine.isAutonomousMode()).toBe(false);
      stateMachine.startAutopilot();
      expect(stateMachine.isAutonomousMode()).toBe(true);
    });

    it('should calculate dwell time and schedule timer on state entry', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      const observer: IStateObserver = { onStateChange: vi.fn() };
      stateMachine.subscribe(observer);
      stateMachine.startAutopilot();
      expect(stateMachine.isAutonomousMode()).toBe(true);
      expect(observer.onStateChange).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2000);
      expect(observer.onStateChange).toHaveBeenCalled();
    });

    it('should continue autonomous loop until interrupted', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      const observer: IStateObserver = { onStateChange: vi.fn() };
      stateMachine.subscribe(observer);
      stateMachine.startAutopilot();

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
  });

  describe('stopAutopilot()', () => {
    it('should stop autonomous transitions', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.startAutopilot();
      expect(stateMachine.isAutonomousMode()).toBe(true);

      stateMachine.stopAutonomousTransitions();
      expect(stateMachine.isAutonomousMode()).toBe(false);
    });

    it('should be safe to call when not in autopilot mode', () => {
      expect(() => stateMachine.stopAutonomousTransitions()).not.toThrow();
      expect(stateMachine.isAutonomousMode()).toBe(false);
    });
  });
});
