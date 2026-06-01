import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StateMachine, ConnectionState, StateTransitionMatrix } from './state-machine/index.js';
import { ConfigurationManager } from './config/index.js';
import { TraceManager } from './trace/index.js';

describe('Integration Tests', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('Task 16.1: Autopilot basic flow', () => {
    it('should start simulator in autopilot mode and observe autonomous transitions', () => {
      // Initialize components
      const configManager = new ConfigurationManager();
      const stateMachine = new StateMachine();
      const traceManager = new TraceManager();

      // Create a fast transition matrix for testing
      const fastMatrix = configManager.getTransitionMatrix();
      // Modify to have very short dwell times for testing
      const states = Object.values(ConnectionState);
      for (const fromState of states) {
        for (const toState of states) {
          fastMatrix[fromState][toState].minDwellTime = 0.01; // 10ms
          fastMatrix[fromState][toState].maxDwellTime = 0.05; // 50ms
        }
      }

      // Set up state machine with fast configuration
      stateMachine.setTransitionMatrix(fastMatrix);
      stateMachine.setTraceRecorder((entry) => {
        traceManager.recordEntry(entry);
      });

      // Track state changes
      const observedStates: ConnectionState[] = [];
      stateMachine.subscribe({
        onStateChange: (state: ConnectionState) => {
          observedStates.push(state);
        }
      });

      // Start autopilot mode
      stateMachine.startAutopilot();

      // Verify mode is autopilot
      expect(stateMachine.getMode()).toBe('autopilot');

      // Observe autonomous transitions over 10 seconds (10000ms)
      // Advance time in small increments to allow transitions to occur
      for (let i = 0; i < 200; i++) {
        vi.advanceTimersByTime(50); // Advance 50ms at a time
      }

      // Verify state changes occurred
      expect(observedStates.length).toBeGreaterThan(0);

      // Verify transitions were recorded to trace
      const traceEntries = traceManager.getEntries();
      expect(traceEntries.length).toBeGreaterThan(0);

      // Verify all trace entries have valid timestamps, states, and regions
      for (const entry of traceEntries) {
        expect(entry.timestamp).toBeDefined();
        expect(entry.state).toBeDefined();
        expect(Object.values(ConnectionState)).toContain(entry.state);
        
        // Verify ISO8601 timestamp format
        expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      }

      // Stop autonomous transitions
      stateMachine.stopAutonomousTransitions();
    });

    it('should respect dwell times within configured ranges', () => {
      const configManager = new ConfigurationManager();
      const stateMachine = new StateMachine();

      // Use a transition matrix with guaranteed state changes (no self-transitions)
      const noSelfTransitionMatrix: StateTransitionMatrix = {
        [ConnectionState.Disconnected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 5, maxDwellTime: 10 },
          [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 2, maxDwellTime: 3 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
        },
        [ConnectionState.Connecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 2, maxDwellTime: 3 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
        },
        [ConnectionState.Connected]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 60, maxDwellTime: 300 },
          [ConnectionState.Interrupted]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 2, maxDwellTime: 5 }
        },
        [ConnectionState.Interrupted]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 2, maxDwellTime: 10 },
          [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
        },
        [ConnectionState.Reconnecting]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 2, maxDwellTime: 3 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 2, maxDwellTime: 5 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
        },
        [ConnectionState.DisconnectingToReconnect]: {
          [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 2 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
        },
        [ConnectionState.Disconnecting]: {
          [ConnectionState.Disconnected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 3 },
          [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
          [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
        }
      };

      stateMachine.setTransitionMatrix(noSelfTransitionMatrix);

      // Track transition times
      const transitionTimes: number[] = [];
      let lastTransitionTime = Date.now();

      stateMachine.subscribe({
        onStateChange: () => {
          const now = Date.now();
          const dwellTime = now - lastTransitionTime;
          transitionTimes.push(dwellTime);
          lastTransitionTime = now;
        }
      });

      stateMachine.startAutopilot();

      // Observe transitions over 30 seconds
      for (let i = 0; i < 300; i++) {
        vi.advanceTimersByTime(100);
      }

      // Verify at least some transitions occurred
      expect(transitionTimes.length).toBeGreaterThan(0);

      // Verify dwell times are within reasonable ranges
      for (const dwellTime of transitionTimes) {
        expect(dwellTime).toBeGreaterThan(0);
        expect(dwellTime).toBeLessThan(4000); // Less than 4 seconds (max dwell time in test matrix is 3s)
      }

      stateMachine.stopAutonomousTransitions();
    });
  });

  describe('Task 16.2: Playback basic flow', () => {
    it('should load trace and replay deterministically', async () => {
      const fs = await import('fs/promises');
      const traceManager = new TraceManager();
      const stateMachine = new StateMachine();

      // Create a sample trace file
      const sampleTrace = {
        version: '1.0',
        metadata: {
          created: new Date().toISOString(),
          mode: 'autopilot' as const
        },
        entries: [
          {
            timestamp: '2026-05-10T10:00:00.000Z',
            state: ConnectionState.Disconnected,
            region: null
          },
          {
            timestamp: '2026-05-10T10:00:02.000Z',
            state: ConnectionState.Connecting,
            region: null
          },
          {
            timestamp: '2026-05-10T10:00:05.000Z',
            state: ConnectionState.Connected,
            region: 'usa-new-york-1'
          }
        ]
      };

      const traceFilePath = './test-integration-trace.json';
      await fs.writeFile(traceFilePath, JSON.stringify(sampleTrace, null, 2), 'utf-8');

      try {
        // Load trace
        const loadedTrace = await traceManager.loadTrace(traceFilePath);

        // Verify trace loaded correctly
        expect(loadedTrace.version).toBe('1.0');
        expect(loadedTrace.entries).toHaveLength(3);

        // Track observed states during playback
        const observedStates: Array<{ state: ConnectionState; region: string | null }> = [];
        stateMachine.subscribe({
          onStateChange: (state: ConnectionState, timestamp: Date, region: string | null) => {
            observedStates.push({ state, region });
          }
        });

        // Set up trace recording for playback
        const newTraceManager = new TraceManager();
        stateMachine.setTraceRecorder((entry) => {
          newTraceManager.recordEntry(entry);
        });

        // Start playback mode
        stateMachine.startPlayback(loadedTrace, false);

        // Verify mode switched to playback
        expect(stateMachine.getMode()).toBe('playback');

        // Execute playback by advancing time
        vi.advanceTimersByTime(0); // First entry

        const time1 = new Date('2026-05-10T10:00:00.000Z').getTime();
        const time2 = new Date('2026-05-10T10:00:02.000Z').getTime();
        const time3 = new Date('2026-05-10T10:00:05.000Z').getTime();

        vi.advanceTimersByTime(time2 - time1); // Second entry
        vi.advanceTimersByTime(time3 - time2); // Third entry

        // Verify deterministic replay (initial state + trace entries, excluding self-transitions)
        expect(observedStates).toHaveLength(3);
        // Initial state notification from startPlayback
        expect(observedStates[0].state).toBe(ConnectionState.Disconnected);
        expect(observedStates[0].region).toBe(null);
        // First trace entry is Disconnected (same as initial, self-transition - no notification)
        // Second trace entry
        expect(observedStates[1].state).toBe(ConnectionState.Connecting);
        expect(observedStates[1].region).toBe(null);
        // Third trace entry
        expect(observedStates[2].state).toBe(ConnectionState.Connected);
        expect(observedStates[2].region).toBe('usa-new-york-1');

        // Verify new trace was recorded during playback (initial state + actual state changes)
        const newTraceEntries = newTraceManager.getEntries();
        expect(newTraceEntries).toHaveLength(3);
      } finally {
        // Cleanup (ignore if file doesn't exist)
        try {
          await fs.unlink(traceFilePath);
        } catch (error: any) {
          if (error.code !== 'ENOENT') {
            throw error;
          }
        }
      }
    });
  });

  describe('Task 16.3: CLI interruption', () => {
    it('should handle connect command during autopilot and resume', () => {
      const configManager = new ConfigurationManager();
      const stateMachine = new StateMachine();
      const traceManager = new TraceManager();

      // Create fast transition matrix
      const fastMatrix = configManager.getTransitionMatrix();
      const states = Object.values(ConnectionState);
      for (const fromState of states) {
        for (const toState of states) {
          fastMatrix[fromState][toState].minDwellTime = 0.01;
          fastMatrix[fromState][toState].maxDwellTime = 0.05;
        }
      }

      stateMachine.setTransitionMatrix(fastMatrix);
      stateMachine.setTraceRecorder((entry) => {
        traceManager.recordEntry(entry);
      });

      // Track state changes
      const observedStates: ConnectionState[] = [];
      stateMachine.subscribe({
        onStateChange: (state: ConnectionState) => {
          observedStates.push(state);
        }
      });

      // Start autopilot mode
      stateMachine.startAutopilot();

      // Let some autonomous transitions occur
      for (let i = 0; i < 100; i++) {
        vi.advanceTimersByTime(50);
      }

      const statesBeforeInterrupt = observedStates.length;

      // Simulate connect command (CLI interruption)
      stateMachine.stopAutonomousTransitions();
      stateMachine.transitionTo(ConnectionState.Connected, 'germany-frankfurt-1');

      // Verify immediate transition to Connected
      expect(stateMachine.getCurrentState()).toBe(ConnectionState.Connected);
      expect(stateMachine.getCurrentRegion()).toBe('germany-frankfurt-1');

      // Resume autopilot
      stateMachine.startAutopilot();

      // Verify autopilot resumes from Connected state
      for (let i = 0; i < 100; i++) {
        vi.advanceTimersByTime(50);
      }

      // Verify more transitions occurred after resuming
      expect(observedStates.length).toBeGreaterThan(statesBeforeInterrupt);

      // Verify CLI transition was recorded to trace
      const traceEntries = traceManager.getEntries();
      const connectEntry = traceEntries.find(
        entry => entry.state === ConnectionState.Connected && entry.region === 'germany-frankfurt-1'
      );
      expect(connectEntry).toBeDefined();

      stateMachine.stopAutonomousTransitions();
    });
  });

  describe('Task 16.4: Trace recording', () => {
    it('should record all transitions and save to file', async () => {
      const fs = await import('fs/promises');
      const configManager = new ConfigurationManager();
      const stateMachine = new StateMachine();
      const traceManager = new TraceManager();

      stateMachine.setTransitionMatrix(configManager.getTransitionMatrix());
      stateMachine.setTraceRecorder((entry) => {
        traceManager.recordEntry(entry);
      });

      // Run simulator in autopilot mode
      stateMachine.startAutopilot();

      // Run for 30 seconds
      for (let i = 0; i < 300; i++) {
        vi.advanceTimersByTime(100);
      }

      stateMachine.stopAutonomousTransitions();

      // Save trace to file
      const traceFilePath = './test-integration-recorded-trace.json';
      await traceManager.saveTrace(traceFilePath);

      try {
        // Verify file exists
        const stats = await fs.stat(traceFilePath);
        expect(stats.isFile()).toBe(true);

        // Verify file contains valid JSON
        const fileContent = await fs.readFile(traceFilePath, 'utf-8');
        const parsedTrace = JSON.parse(fileContent);

        // Verify trace structure
        expect(parsedTrace.version).toBe('1.0');
        expect(parsedTrace.metadata).toBeDefined();
        expect(parsedTrace.entries).toBeDefined();
        expect(Array.isArray(parsedTrace.entries)).toBe(true);

        // Verify all transitions recorded with timestamps, states, regions
        for (const entry of parsedTrace.entries) {
          expect(entry.timestamp).toBeDefined();
          expect(entry.state).toBeDefined();
          expect('region' in entry).toBe(true);

          // Verify ISO8601 timestamp format
          expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

          // Verify state is valid
          expect(Object.values(ConnectionState)).toContain(entry.state);
        }

        // Load trace and verify round-trip preservation
        const loadedTrace = await traceManager.loadTrace(traceFilePath);
        expect(loadedTrace.version).toBe(parsedTrace.version);
        expect(loadedTrace.entries.length).toBe(parsedTrace.entries.length);

        for (let i = 0; i < loadedTrace.entries.length; i++) {
          expect(loadedTrace.entries[i].timestamp).toBe(parsedTrace.entries[i].timestamp);
          expect(loadedTrace.entries[i].state).toBe(parsedTrace.entries[i].state);
          expect(loadedTrace.entries[i].region).toBe(parsedTrace.entries[i].region);
        }
      } finally {
        // Cleanup (ignore if file doesn't exist)
        try {
          await fs.unlink(traceFilePath);
        } catch (error: any) {
          if (error.code !== 'ENOENT') {
            throw error;
          }
        }
      }
    });
  });

  describe('Task 16.5: Monitor stream', () => {
    it('should stream state changes as JSON', () => {
      const configManager = new ConfigurationManager();
      const stateMachine = new StateMachine();

      // Create fast transition matrix
      const fastMatrix = configManager.getTransitionMatrix();
      const states = Object.values(ConnectionState);
      for (const fromState of states) {
        for (const toState of states) {
          fastMatrix[fromState][toState].minDwellTime = 0.01;
          fastMatrix[fromState][toState].maxDwellTime = 0.05;
        }
      }

      stateMachine.setTransitionMatrix(fastMatrix);

      // Track monitor output
      const monitorOutput: Array<{ state: string; timestamp: string; region: string | null }> = [];

      // Simulate monitor command subscription
      stateMachine.subscribe({
        onStateChange: (state: ConnectionState, timestamp: Date, region: string | null) => {
          // Format as JSON like the monitor command does
          monitorOutput.push({
            state: state,
            timestamp: timestamp.toISOString(),
            region: region
          });
        }
      });

      // Print current state immediately (as monitor command does)
      const currentState = stateMachine.getCurrentState();
      const currentRegion = stateMachine.getCurrentRegion();
      const currentTimestamp = new Date().toISOString();
      monitorOutput.push({
        state: currentState,
        timestamp: currentTimestamp,
        region: currentRegion
      });

      // Start autopilot mode
      stateMachine.startAutopilot();

      // Verify current state was printed immediately
      expect(monitorOutput.length).toBe(1);
      expect(monitorOutput[0].state).toBe(ConnectionState.Disconnected);

      // Run for a bit to generate state changes
      for (let i = 0; i < 200; i++) {
        vi.advanceTimersByTime(50);
      }

      // Verify state changes were streamed
      expect(monitorOutput.length).toBeGreaterThan(1);

      // Verify all output is valid JSON format
      for (const output of monitorOutput) {
        expect(output.state).toBeDefined();
        expect(output.timestamp).toBeDefined();
        expect('region' in output).toBe(true);

        // Verify timestamp is ISO8601
        expect(output.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      }

      // Simulate SIGINT (graceful exit)
      stateMachine.stopAutonomousTransitions();
      // In real implementation, this would exit with code 0
    });
  });
});
