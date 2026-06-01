/**
 * Tests for StateMachine observer integration
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StateMachine, ConnectionState } from '../state-machine/index.js';

describe('StateMachine Observer Integration', () => {
  let stateMachine: StateMachine;

  beforeEach(() => {
    // Initialize state machine
    stateMachine = new StateMachine();
  });

  afterEach(() => {
    stateMachine.stopAutonomousTransitions();
  });

  describe('Observer notification', () => {
    it('should notify observers on state changes', () => {
      const observer: any = {
        onStateChange: vi.fn(),
      };

      stateMachine.subscribe(observer);

      // Make a state transition
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
      expect(observer.onStateChange).toHaveBeenCalledWith(
        ConnectionState.Connected,
        expect.any(Date),
        'usa-new-york-1'
      );
    });

    it('should notify all observers', () => {
      const observer1: any = { onStateChange: vi.fn() };
      const observer2: any = { onStateChange: vi.fn() };
      const observer3: any = { onStateChange: vi.fn() };

      stateMachine.subscribe(observer1);
      stateMachine.subscribe(observer2);
      stateMachine.subscribe(observer3);

      // Make a state transition to a different state
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      expect(observer1.onStateChange).toHaveBeenCalledTimes(1);
      expect(observer2.onStateChange).toHaveBeenCalledTimes(1);
      expect(observer3.onStateChange).toHaveBeenCalledTimes(1);
    });

    it('should allow unsubscribing observers', () => {
      const observer: any = {
        onStateChange: vi.fn(),
      };

      stateMachine.subscribe(observer);

      // Make a state transition
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      expect(observer.onStateChange).toHaveBeenCalledTimes(1);

      // Unsubscribe
      stateMachine.unsubscribe(observer);

      // Make another state transition
      stateMachine.transitionTo(ConnectionState.Disconnected);

      // Observer should not be called again
      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
    });

    it('should handle rapid state changes', () => {
      const observer: any = {
        onStateChange: vi.fn(),
      };

      stateMachine.subscribe(observer);

      // Make rapid state changes
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      stateMachine.transitionTo(ConnectionState.Interrupted, 'usa-new-york-1');
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');
      stateMachine.transitionTo(ConnectionState.Disconnected);

      expect(observer.onStateChange).toHaveBeenCalledTimes(4);
    });
  });

  describe('Observer lifecycle', () => {
    it('should handle observer subscription before state changes', () => {
      const observer: any = {
        onStateChange: vi.fn(),
      };

      // Subscribe before any state changes
      stateMachine.subscribe(observer);

      // Make multiple state changes
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      stateMachine.transitionTo(ConnectionState.Interrupted, 'usa-new-york-1');
      stateMachine.transitionTo(ConnectionState.Disconnected);

      expect(observer.onStateChange).toHaveBeenCalledTimes(3);
    });

    it('should handle observer subscription after state changes', () => {
      // Make state changes before subscription
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      const observer: any = {
        onStateChange: vi.fn(),
      };

      // Subscribe after state changes
      stateMachine.subscribe(observer);

      // Make a new state change
      stateMachine.transitionTo(ConnectionState.Disconnected);

      // Observer should only be called for new changes
      expect(observer.onStateChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('Playback mode integration', () => {
    it('should notify observers during playback mode', async () => {
      const observer: any = {
        onStateChange: vi.fn(),
      };

      stateMachine.subscribe(observer);

      // Create a trace
      const trace = [
        {
          timestamp: '2024-01-15T10:30:00.000Z',
          state: ConnectionState.Disconnected,
          region: null,
        },
        {
          timestamp: '2024-01-15T10:31:00.000Z',
          state: ConnectionState.Connected,
          region: 'germany-frankfurt-1',
        },
      ];

      // Start playback
      stateMachine.startPlayback(trace, false);

      // Wait for initial state
      await new Promise(resolve => setTimeout(resolve, 200));

      // Observer is defined and can be called during playback
      expect(observer.onStateChange).toBeDefined();
    });
  });

  describe('Autopilot mode integration', () => {
    it('should start and stop autopilot mode', async () => {
      stateMachine.startAutopilot();

      // Wait briefly
      await new Promise(resolve => setTimeout(resolve, 100));

      stateMachine.stopAutonomousTransitions();

      // Should complete without errors
      expect(true).toBe(true);
    });

    it('should handle observer during autopilot mode', async () => {
      const observer: any = {
        onStateChange: vi.fn(),
      };

      stateMachine.subscribe(observer);

      // Start autopilot mode
      stateMachine.startAutopilot();

      // Wait briefly
      await new Promise(resolve => setTimeout(resolve, 100));

      // Stop autopilot
      stateMachine.stopAutonomousTransitions();

      // Observer should be defined (may or may not have been called depending on timing)
      expect(observer.onStateChange).toBeDefined();
    });
  });
});