import { describe, it, expect, vi } from 'vitest';
import { ConnectionState, IStateObserver, StateMachine } from './index';

describe('Task 2.2: StateMachine class implementation', () => {
  describe('Constructor and initialization', () => {
    it('should initialize state to Disconnected', () => {
      const stateMachine = new StateMachine();
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
    });

    it('should initialize region to null', () => {
      const stateMachine = new StateMachine();
      expect(stateMachine.getCurrentRegion()).toBeNull();
    });
  });

  describe('getCurrentState()', () => {
    it('should return the current state', () => {
      const stateMachine = new StateMachine();
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
    });

    it('should return updated state after transition', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Connected);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
    });
  });

  describe('getCurrentRegion()', () => {
    it('should return null initially', () => {
      const stateMachine = new StateMachine();
      expect(stateMachine.getCurrentRegion()).toBeNull();
    });

    it('should return the region after transition with region', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      expect(stateMachine.getCurrentRegion()).toBe('usa-new-york-1');
    });

    it('should preserve region across transitions without region parameter', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Interrupted);
      expect(stateMachine.getCurrentRegion()).toBe('germany-frankfurt-1');
    });

    it('should clear region when transitioning to Disconnected', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Disconnected);
      expect(stateMachine.getCurrentRegion()).toBeNull();
    });
  });

  describe('transitionTo()', () => {
    it('should transition to the specified state', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Connecting);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connecting);
    });

    it('should allow self-transitions', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Disconnected);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
    });

    it('should allow transitions to any state from any state', () => {
      const stateMachine = new StateMachine();

      stateMachine.transitionTo(ConnectionState.Connected);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);

      stateMachine.transitionTo(ConnectionState.Interrupted);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Interrupted);

      stateMachine.transitionTo(ConnectionState.Disconnected);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Disconnected);
    });

    it('should update region when provided', () => {
      const stateMachine = new StateMachine();
      stateMachine.transitionTo(ConnectionState.Connected, 'japan-tokyo-1');
      expect(stateMachine.getCurrentRegion()).toBe('japan-tokyo-1');
    });

    it('should emit state change to observers', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
      expect(observer.onStateChange).toHaveBeenCalledWith(
        ConnectionState.Connected,
        expect.any(Date),
        'usa-new-york-1'
      );
    });

    it('should emit state change with a valid region when transitioning to connection-related states', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connecting);

      expect(observer.onStateChange).toHaveBeenCalledWith(
        ConnectionState.Connecting,
        expect.any(Date),
        expect.stringMatching(/^(usa-new-york-1|germany-frankfurt-1|japan-tokyo-1|uk-london-1|singapore-1)$/)
      );
    });

    it('should not notify observers on self-transitions', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Disconnected);

      expect(observer.onStateChange).not.toHaveBeenCalled();
    });

    it('should notify observers when Connected region changes without state change', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Connected, 'japan-tokyo-1');

      expect(observer.onStateChange).toHaveBeenCalledTimes(2);
      expect(observer.onStateChange).toHaveBeenLastCalledWith(
        ConnectionState.Connected,
        expect.any(Date),
        'japan-tokyo-1'
      );
    });

    it('should not notify observers when Connected region is unchanged', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');

      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('trace recording via transitionTo()', () => {
    it('should record trace entries when state changes', () => {
      const stateMachine = new StateMachine();
      const recorder = vi.fn();
      stateMachine.setTraceRecorder(recorder);

      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      expect(recorder).toHaveBeenCalledTimes(1);
      expect(recorder).toHaveBeenCalledWith({
        timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        state: ConnectionState.Connected,
        region: 'usa-new-york-1',
      });
    });

    it('should not record trace on self-transitions', () => {
      const stateMachine = new StateMachine();
      const recorder = vi.fn();
      stateMachine.setTraceRecorder(recorder);

      stateMachine.transitionTo(ConnectionState.Disconnected);

      expect(recorder).not.toHaveBeenCalled();
    });

    it('should record trace when Connected region changes', () => {
      const stateMachine = new StateMachine();
      const recorder = vi.fn();
      stateMachine.setTraceRecorder(recorder);

      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Connected, 'japan-tokyo-1');

      expect(recorder).toHaveBeenCalledTimes(2);
      expect(recorder).toHaveBeenLastCalledWith({
        timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        state: ConnectionState.Connected,
        region: 'japan-tokyo-1',
      });
    });

    it('should not record trace when Connected region is unchanged', () => {
      const stateMachine = new StateMachine();
      const recorder = vi.fn();
      stateMachine.setTraceRecorder(recorder);

      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');

      expect(recorder).toHaveBeenCalledTimes(1);
    });
  });

  describe('Observer pattern (subscribe/unsubscribe)', () => {
    it('should allow subscribing an observer', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connected);

      expect(observer.onStateChange).toHaveBeenCalled();
    });

    it('should notify multiple observers', () => {
      const stateMachine = new StateMachine();
      const observer1: IStateObserver = {
        onStateChange: vi.fn()
      };
      const observer2: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer1);
      stateMachine.subscribe(observer2);
      stateMachine.transitionTo(ConnectionState.Connected);

      expect(observer1.onStateChange).toHaveBeenCalledTimes(1);
      expect(observer2.onStateChange).toHaveBeenCalledTimes(1);
    });

    it('should allow unsubscribing an observer', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.unsubscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connected);

      expect(observer.onStateChange).not.toHaveBeenCalled();
    });

    it('should not notify unsubscribed observer while others remain subscribed', () => {
      const stateMachine = new StateMachine();
      const observer1: IStateObserver = {
        onStateChange: vi.fn()
      };
      const observer2: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer1);
      stateMachine.subscribe(observer2);
      stateMachine.unsubscribe(observer1);
      stateMachine.transitionTo(ConnectionState.Connected);

      expect(observer1.onStateChange).not.toHaveBeenCalled();
      expect(observer2.onStateChange).toHaveBeenCalledTimes(1);
    });

    it('should handle unsubscribing non-existent observer gracefully', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      expect(() => stateMachine.unsubscribe(observer)).not.toThrow();
    });

    it('should handle subscribing the same observer multiple times', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);
      stateMachine.subscribe(observer);
      stateMachine.transitionTo(ConnectionState.Connected);

      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('Single-state invariant', () => {
    it('should maintain exactly one active state at all times', () => {
      const stateMachine = new StateMachine();

      expect(stateMachine.getCurrentState()).toBeDefined();

      stateMachine.transitionTo(ConnectionState.Connecting);
      expect(stateMachine.getCurrentState()).toBeDefined();

      stateMachine.transitionTo(ConnectionState.Connected);
      expect(stateMachine.getCurrentState()).toBeDefined();

      stateMachine.transitionTo(ConnectionState.Disconnected);
      expect(stateMachine.getCurrentState()).toBeDefined();
    });

    it('should never have undefined or null state', () => {
      const stateMachine = new StateMachine();

      const states = [
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        ConnectionState.Connected,
        ConnectionState.Interrupted,
        ConnectionState.Reconnecting,
        ConnectionState.DisconnectingToReconnect,
        ConnectionState.Disconnecting
      ];

      states.forEach(state => {
        stateMachine.transitionTo(state);
        expect(stateMachine.getCurrentState()).not.toBeNull();
        expect(stateMachine.getCurrentState()).not.toBeUndefined();
        expect(stateMachine.getCurrentState()).toBe(state);
      });
    });
  });

  describe('Edge cases', () => {
    it('should handle rapid successive transitions', () => {
      const stateMachine = new StateMachine();
      const observer: IStateObserver = {
        onStateChange: vi.fn()
      };

      stateMachine.subscribe(observer);

      stateMachine.transitionTo(ConnectionState.Connecting);
      stateMachine.transitionTo(ConnectionState.Connected);
      stateMachine.transitionTo(ConnectionState.Interrupted);
      stateMachine.transitionTo(ConnectionState.Reconnecting);
      stateMachine.transitionTo(ConnectionState.Connected);

      expect(observer.onStateChange).toHaveBeenCalledTimes(5);
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
    });

    it('should provide accurate timestamps for state changes', () => {
      const stateMachine = new StateMachine();
      let capturedTimestamp: Date | null = null;

      const observer: IStateObserver = {
        onStateChange: (state, timestamp, region) => {
          capturedTimestamp = timestamp;
        }
      };

      stateMachine.subscribe(observer);
      const beforeTransition = new Date();
      stateMachine.transitionTo(ConnectionState.Connected);
      const afterTransition = new Date();

      expect(capturedTimestamp).not.toBeNull();
      expect(capturedTimestamp!.getTime()).toBeGreaterThanOrEqual(beforeTransition.getTime());
      expect(capturedTimestamp!.getTime()).toBeLessThanOrEqual(afterTransition.getTime());
    });
  });
});
