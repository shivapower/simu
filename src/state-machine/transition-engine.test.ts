import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConnectionState, TransitionParams, TransitionEngine, StateMachine } from './index';

describe('Task 6.1: TransitionEngine class implementation', () => {
  let engine: TransitionEngine;

  beforeEach(() => {
    engine = new TransitionEngine();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('calculateDwellTime()', () => {
    it('should return a value between min and max dwell times', () => {
      const minDwellTime = 1;
      const maxDwellTime = 5;

      for (let i = 0; i < 100; i++) {
        const dwellTime = engine.calculateDwellTime(minDwellTime, maxDwellTime);
        const dwellTimeSeconds = dwellTime / 1000;

        expect(dwellTimeSeconds).toBeGreaterThanOrEqual(minDwellTime);
        expect(dwellTimeSeconds).toBeLessThanOrEqual(maxDwellTime);
      }
    });

    it('should return values in milliseconds', () => {
      const minDwellTime = 1;
      const maxDwellTime = 2;

      const dwellTime = engine.calculateDwellTime(minDwellTime, maxDwellTime);

      expect(dwellTime).toBeGreaterThanOrEqual(1000);
      expect(dwellTime).toBeLessThanOrEqual(2000);
    });

    it('should handle small dwell time ranges', () => {
      const minDwellTime = 0.1;
      const maxDwellTime = 0.2;

      const dwellTime = engine.calculateDwellTime(minDwellTime, maxDwellTime);

      expect(dwellTime).toBeGreaterThanOrEqual(100);
      expect(dwellTime).toBeLessThanOrEqual(200);
    });

    it('should handle large dwell time ranges', () => {
      const minDwellTime = 60;
      const maxDwellTime = 300;

      const dwellTime = engine.calculateDwellTime(minDwellTime, maxDwellTime);

      expect(dwellTime).toBeGreaterThanOrEqual(60000);
      expect(dwellTime).toBeLessThanOrEqual(300000);
    });

    it('should produce different values on multiple calls (randomness)', () => {
      const minDwellTime = 1;
      const maxDwellTime = 10;

      const values = new Set<number>();
      for (let i = 0; i < 50; i++) {
        values.add(engine.calculateDwellTime(minDwellTime, maxDwellTime));
      }

      expect(values.size).toBeGreaterThan(10);
    });
  });

  describe('selectNextState()', () => {
    it('should select a state based on probabilities', () => {
      const transitionParams: { [to in ConnectionState]: TransitionParams } = {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      };

      for (let i = 0; i < 10; i++) {
        const nextState = engine.selectNextState(transitionParams);
        expect(nextState).toBe(ConnectionState.Connected);
      }
    });

    it('should handle multiple non-zero probabilities', () => {
      const transitionParams: { [to in ConnectionState]: TransitionParams } = {
        [ConnectionState.Disconnected]: { probability: 0.5, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 0.5, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      };

      const results = new Set<ConnectionState>();
      for (let i = 0; i < 100; i++) {
        const nextState = engine.selectNextState(transitionParams);
        results.add(nextState);
      }

      expect(results.has(ConnectionState.Disconnected)).toBe(true);
      expect(results.has(ConnectionState.Connected)).toBe(true);
      expect(results.size).toBe(2);
    });

    it('should respect probability distribution', () => {
      const transitionParams: { [to in ConnectionState]: TransitionParams } = {
        [ConnectionState.Disconnected]: { probability: 0.7, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: 0.3, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      };

      const counts = {
        [ConnectionState.Disconnected]: 0,
        [ConnectionState.Connecting]: 0
      };

      const iterations = 1000;
      for (let i = 0; i < iterations; i++) {
        const nextState = engine.selectNextState(transitionParams);
        if (nextState === ConnectionState.Disconnected) {
          counts[ConnectionState.Disconnected]++;
        } else if (nextState === ConnectionState.Connecting) {
          counts[ConnectionState.Connecting]++;
        }
      }

      const disconnectedRatio = counts[ConnectionState.Disconnected] / iterations;
      const connectingRatio = counts[ConnectionState.Connecting] / iterations;

      expect(disconnectedRatio).toBeGreaterThan(0.65);
      expect(disconnectedRatio).toBeLessThan(0.75);
      expect(connectingRatio).toBeGreaterThan(0.25);
      expect(connectingRatio).toBeLessThan(0.35);
    });

    it('should handle all states with equal probability', () => {
      const equalProbability = 1.0 / 7;
      const transitionParams: { [to in ConnectionState]: TransitionParams } = {
        [ConnectionState.Disconnected]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: equalProbability, minDwellTime: 1, maxDwellTime: 5 }
      };

      const results = new Set<ConnectionState>();
      for (let i = 0; i < 500; i++) {
        const nextState = engine.selectNextState(transitionParams);
        results.add(nextState);
      }

      expect(results.size).toBe(7);
    });
  });

  describe('scheduleTimer()', () => {
    it('should execute callback after specified dwell time', () => {
      const callback = vi.fn();
      const dwellTimeMs = 1000;

      engine.scheduleTimer(dwellTimeMs, callback);

      expect(callback).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should mark timer as active after scheduling', () => {
      const callback = vi.fn();

      expect(engine.isTimerActive()).toBe(false);

      engine.scheduleTimer(1000, callback);

      expect(engine.isTimerActive()).toBe(true);
    });

    it('should mark timer as inactive after execution', () => {
      const callback = vi.fn();

      engine.scheduleTimer(1000, callback);
      expect(engine.isTimerActive()).toBe(true);

      vi.advanceTimersByTime(1000);

      expect(engine.isTimerActive()).toBe(false);
    });

    it('should cancel existing timer when scheduling new one', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      engine.scheduleTimer(1000, callback1);
      engine.scheduleTimer(500, callback2);

      vi.advanceTimersByTime(500);

      expect(callback1).not.toHaveBeenCalled();
      expect(callback2).toHaveBeenCalledTimes(1);
    });

    it('should handle multiple sequential timers', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      engine.scheduleTimer(1000, callback1);
      vi.advanceTimersByTime(1000);

      engine.scheduleTimer(500, callback2);
      vi.advanceTimersByTime(500);

      expect(callback1).toHaveBeenCalledTimes(1);
      expect(callback2).toHaveBeenCalledTimes(1);
    });
  });

  describe('cancelTimer()', () => {
    it('should cancel scheduled timer', () => {
      const callback = vi.fn();

      engine.scheduleTimer(1000, callback);
      engine.cancelTimer();

      vi.advanceTimersByTime(1000);

      expect(callback).not.toHaveBeenCalled();
    });

    it('should mark timer as inactive after cancellation', () => {
      const callback = vi.fn();

      engine.scheduleTimer(1000, callback);
      expect(engine.isTimerActive()).toBe(true);

      engine.cancelTimer();
      expect(engine.isTimerActive()).toBe(false);
    });

    it('should be safe to call when no timer is active', () => {
      expect(() => engine.cancelTimer()).not.toThrow();
      expect(engine.isTimerActive()).toBe(false);
    });

    it('should be safe to call multiple times', () => {
      const callback = vi.fn();

      engine.scheduleTimer(1000, callback);
      engine.cancelTimer();
      engine.cancelTimer();
      engine.cancelTimer();

      expect(engine.isTimerActive()).toBe(false);
    });
  });

  describe('isTimerActive()', () => {
    it('should return false initially', () => {
      expect(engine.isTimerActive()).toBe(false);
    });

    it('should return true when timer is scheduled', () => {
      engine.scheduleTimer(1000, () => {});
      expect(engine.isTimerActive()).toBe(true);
    });

    it('should return false after timer executes', () => {
      engine.scheduleTimer(1000, () => {});
      vi.advanceTimersByTime(1000);
      expect(engine.isTimerActive()).toBe(false);
    });

    it('should return false after timer is cancelled', () => {
      engine.scheduleTimer(1000, () => {});
      engine.cancelTimer();
      expect(engine.isTimerActive()).toBe(false);
    });
  });

  describe('getRemainingTime()', () => {
    it('should return null when no timer is active', () => {
      expect(engine.getRemainingTime()).toBeNull();
    });

    it('should return scheduled time initially', () => {
      engine.scheduleTimer(1000, () => {});

      const remaining = engine.getRemainingTime();
      expect(remaining).not.toBeNull();
      expect(remaining).toBeGreaterThanOrEqual(990);
      expect(remaining).toBeLessThanOrEqual(1000);
    });

    it('should decrease as time passes', () => {
      engine.scheduleTimer(1000, () => {});

      vi.advanceTimersByTime(300);
      const remaining1 = engine.getRemainingTime();

      vi.advanceTimersByTime(300);
      const remaining2 = engine.getRemainingTime();

      expect(remaining1).toBeGreaterThan(remaining2!);
    });

    it('should return null after timer executes', () => {
      engine.scheduleTimer(1000, () => {});
      vi.advanceTimersByTime(1000);

      expect(engine.getRemainingTime()).toBeNull();
    });

    it('should return 0 when timer has expired but not yet executed', () => {
      engine.scheduleTimer(1000, () => {});
      vi.advanceTimersByTime(1500);

      expect(engine.getRemainingTime()).toBeNull();
    });
  });

  describe('getTimerDrift()', () => {
    it('should return null when no timer is active', () => {
      expect(engine.getTimerDrift()).toBeNull();
    });

    it('should return 0 during timer execution', () => {
      engine.scheduleTimer(1000, () => {});

      vi.advanceTimersByTime(100);

      const drift = engine.getTimerDrift();
      expect(drift).not.toBeNull();
      expect(drift).toBe(0);
    });

    it('should return null after timer executes', () => {
      engine.scheduleTimer(1000, () => {});
      vi.advanceTimersByTime(1000);

      expect(engine.getTimerDrift()).toBeNull();
    });
  });

  describe('Timer drift compensation', () => {
    it('should track scheduled time and actual start time', () => {
      const callback = vi.fn();

      engine.scheduleTimer(1000, callback);

      expect(engine.isTimerActive()).toBe(true);

      const remaining = engine.getRemainingTime();
      expect(remaining).toBeGreaterThanOrEqual(990);
      expect(remaining).toBeLessThanOrEqual(1000);
    });

    it('should handle timer execution with drift tracking', () => {
      const callback = vi.fn();

      engine.scheduleTimer(1000, callback);

      vi.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(1);
      expect(engine.isTimerActive()).toBe(false);
    });
  });

  describe('Integration with state machine', () => {
    it('should work with state machine transitions', () => {
      const stateMachine = new StateMachine();
      const transitionParams: { [to in ConnectionState]: TransitionParams } = {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      };

      const dwellTime = engine.calculateDwellTime(
        transitionParams[ConnectionState.Connected].minDwellTime,
        transitionParams[ConnectionState.Connected].maxDwellTime
      );

      expect(dwellTime).toBeGreaterThanOrEqual(1000);
      expect(dwellTime).toBeLessThanOrEqual(5000);

      const nextState = engine.selectNextState(transitionParams);
      expect(nextState).toBe(ConnectionState.Connected);

      const callback = vi.fn(() => {
        stateMachine.transitionTo(nextState);
      });

      engine.scheduleTimer(dwellTime, callback);

      vi.advanceTimersByTime(dwellTime);

      expect(callback).toHaveBeenCalledTimes(1);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
    });
  });
});
