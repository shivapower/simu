import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConnectionState, StateTransitionMatrix, IStateObserver, StateMachine } from './index';

describe('Task 7.2: Implement Playback mode', () => {
  let stateMachine: StateMachine;
  let transitionMatrix: StateTransitionMatrix;

  beforeEach(() => {
    stateMachine = new StateMachine();
    vi.useFakeTimers();

    transitionMatrix = {
      [ConnectionState.Disconnected]: {
        [ConnectionState.Disconnected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 }
      },
      [ConnectionState.Connecting]: {
        [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Connected]: { probability: 0.8, minDwellTime: 1, maxDwellTime: 2 },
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

  describe('startPlayback()', () => {
    it('should set mode to playback', () => {
      stateMachine.setTransitionMatrix(transitionMatrix);
      stateMachine.startPlayback({
        version: '1.0',
        metadata: {
          created: '2024-01-01T00:00.000Z',
          mode: 'playback'
        },
        entries: [{
          timestamp: '2024-01-01T00:00.000Z',
          state: ConnectionState.Connected,
          region: 'usa-new-york-1'
        }]
      });

      expect(stateMachine.getMode()).toBe('playback');
    });

    it('should execute trace events in order', () => {
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };
      stateMachine.subscribe(observer);
      stateMachine.startPlayback({
        version: '1.0',
        metadata: {
          created: '2024-01-01T00:00.000Z',
          mode: 'playback'
        },
        entries: [
          { timestamp: '2024-01-01T00:00.000Z', state: ConnectionState.Connecting, region: null },
          { timestamp: '2024-01-01T00:00:05.000Z', state: ConnectionState.Connected, region: 'usa-new-york-1' }
        ]
      });

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
      // Without trace recorder, no synchronous recording happens
      expect(observer.onStateChange).toHaveBeenCalledTimes(0);

      vi.advanceTimersByTime(2000);

      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
      expect(stateMachine.getCurrentRegion()).toBe('usa-new-york-1');
      expect(observer.onStateChange).toHaveBeenCalledTimes(2);
    });

    it('should use timestamps from trace for timing', () => {
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };
      stateMachine.subscribe(observer);
      stateMachine.startPlayback({
        version: '1.0',
        metadata: {
          created: '2024-01-01T00:00.000Z',
          mode: 'playback'
        },
        entries: [
          { timestamp: '2024-01-01T00:00.000Z', state: ConnectionState.Connecting, region: null },
          { timestamp: '2024-01-01T00:00:05.000Z', state: ConnectionState.Connected, region: 'usa-new-york-1' }
        ]
      });

      vi.advanceTimersByTime(2000);
      // After 2 seconds, we should have 2 calls: initial state (time 0) + first transition
      expect(observer.onStateChange).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(3000);
      expect(observer.onStateChange).toHaveBeenCalledTimes(2);
    });
  });

  describe('stopPlayback()', () => {
    it('should stop playback', () => {
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };
      stateMachine.subscribe(observer);
      stateMachine.startPlayback({
        version: '1.0',
        metadata: {
          created: '2024-01-01T00:00.000Z',
          mode: 'playback'
        },
        entries: [{
          timestamp: '2024-01-01T00:00.000Z',
          state: ConnectionState.Connected,
          region: 'usa-new-york-1'
        }]
      });

      vi.advanceTimersByTime(1000);
      expect(observer.onStateChange).toHaveBeenCalledTimes(1);

      stateMachine.stopPlayback();
      vi.advanceTimersByTime(5000);
      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
    });

    it('should be safe to call when not in playback mode', () => {
      expect(() => stateMachine.stopPlayback()).not.toThrow();
      expect(stateMachine.isAutonomousMode()).toBe(false);
    });
  });
});
