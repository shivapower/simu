import { Trace } from '../trace/index.js';

/**
 * List of valid VPN regions
 * The first region (usa-new-york-1) is the default region
 */
export const VALID_REGIONS = [
  'usa-new-york-1',
  'germany-frankfurt-1',
  'japan-tokyo-1',
  'uk-london-1',
  'singapore-1'
] as const;

/**
 * Type for valid region names
 */
export type Region = typeof VALID_REGIONS[number];

/**
 * Default region used when no region is specified
 */
export const DEFAULT_REGION: Region = 'usa-new-york-1';

/**
 * Validate if a region name is valid
 * @param region - Region name to validate
 * @returns True if the region is valid, false otherwise
 */
export function isValidRegion(region: string): region is Region {
  return VALID_REGIONS.includes(region as Region);
}

/**
 * ConnectionState enum representing all possible VPN connection states
 * Any state can transition to any other state (including itself)
 */
export enum ConnectionState {
  Disconnected = 'Disconnected',
  Connecting = 'Connecting',
  Connected = 'Connected',
  Interrupted = 'Interrupted',
  Reconnecting = 'Reconnecting',
  DisconnectingToReconnect = 'DisconnectingToReconnect',
  Disconnecting = 'Disconnecting'
}

/**
 * Parameters for a single state transition
 */
export interface TransitionParams {
  /** Probability of this transition occurring (0.0 to 1.0) */
  probability: number;
  /** Minimum time to dwell in the current state before transition (seconds) */
  minDwellTime: number;
  /** Maximum time to dwell in the current state before transition (seconds) */
  maxDwellTime: number;
}

/**
 * State transition matrix defining all possible transitions
 * Maps from each state to all possible target states with their parameters
 */
export type StateTransitionMatrix = {
  [from in ConnectionState]: {
    [to in ConnectionState]: TransitionParams;
  };
};

/**
 * Observer interface for state change notifications
 */
export interface IStateObserver {
  /**
   * Called when the state machine transitions to a new state
   * @param state - The new connection state
   * @param timestamp - When the transition occurred
   * @param region - The current VPN region (null if not connected)
   */
  onStateChange(state: ConnectionState, timestamp: Date, region: string | null): void;
}

/**
 * TransitionEngine class for managing autonomous state transitions
 * Handles dwell time calculation, weighted random state selection, and timer management
 */
export class TransitionEngine {
  private dwellTimer: NodeJS.Timeout | null = null;
  private scheduledTime: number | null = null;
  private actualStartTime: number | null = null;

  /**
   * Calculate a random dwell time between min and max values
   * @param minDwellTime - Minimum dwell time in seconds
   * @param maxDwellTime - Maximum dwell time in seconds
   * @returns Random dwell time in milliseconds
   */
  calculateDwellTime(minDwellTime: number, maxDwellTime: number): number {
    // Convert seconds to milliseconds and generate random value in range
    const minMs = minDwellTime * 1000;
    const maxMs = maxDwellTime * 1000;
    return Math.random() * (maxMs - minMs) + minMs;
  }

  /**
   * Select next state using weighted random selection based on probabilities
   * @param transitionParams - Map of target states to their transition parameters
   * @returns The selected next state
   */
  selectNextState(transitionParams: { [to in ConnectionState]: TransitionParams }): ConnectionState {
    // Generate random value between 0 and 1
    const random = Math.random();
    
    // Accumulate probabilities and select state
    let cumulativeProbability = 0;
    const states = Object.keys(transitionParams) as ConnectionState[];
    
    for (const state of states) {
      cumulativeProbability += transitionParams[state].probability;
      if (random <= cumulativeProbability) {
        return state;
      }
    }
    
    // Fallback to last state (should not happen if probabilities sum to 1.0)
    return states[states.length - 1];
  }

  /**
   * Schedule a timer to execute a callback after the specified dwell time
   * Implements timer drift compensation by tracking scheduled vs actual execution time
   * @param dwellTimeMs - Dwell time in milliseconds
   * @param callback - Function to execute when timer expires
   */
  scheduleTimer(dwellTimeMs: number, callback: () => void): void {
    // Cancel any existing timer
    this.cancelTimer();
    
    // Record scheduled time and actual start time for drift compensation
    this.scheduledTime = dwellTimeMs;
    this.actualStartTime = Date.now();
    
    // Schedule timer
    this.dwellTimer = setTimeout(() => {
      // Calculate drift (difference between scheduled and actual elapsed time)
      const actualElapsed = Date.now() - this.actualStartTime!;
      const drift = actualElapsed - this.scheduledTime!;
      
      // Clear timer state
      this.dwellTimer = null;
      this.scheduledTime = null;
      this.actualStartTime = null;
      
      // Execute callback
      // Note: drift information is calculated but not currently used
      // Future enhancement could adjust next timer based on drift
      callback();
    }, dwellTimeMs);
  }

  /**
   * Cancel the currently scheduled timer
   * Safe to call even if no timer is active
   */
  cancelTimer(): void {
    if (this.dwellTimer !== null) {
      clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
      this.scheduledTime = null;
      this.actualStartTime = null;
    }
  }

  /**
   * Check if a timer is currently active
   * @returns True if a timer is scheduled, false otherwise
   */
  isTimerActive(): boolean {
    return this.dwellTimer !== null;
  }

  /**
   * Get the remaining time on the current timer
   * @returns Remaining time in milliseconds, or null if no timer is active
   */
  getRemainingTime(): number | null {
    if (this.dwellTimer === null || this.scheduledTime === null || this.actualStartTime === null) {
      return null;
    }
    
    const elapsed = Date.now() - this.actualStartTime;
    const remaining = this.scheduledTime - elapsed;
    return Math.max(0, remaining);
  }

  /**
   * Get the current timer drift (how far ahead/behind the timer is)
   * This is primarily for monitoring and debugging purposes
   * @returns Timer drift in milliseconds, or null if no timer is active
   */
  getTimerDrift(): number | null {
    if (this.dwellTimer === null || this.scheduledTime === null || this.actualStartTime === null) {
      return null;
    }
    
    // Calculate how much time has actually elapsed
    const actualElapsed = Date.now() - this.actualStartTime;
    
    // Drift is the difference between actual elapsed and what we expect at this point
    // For a running timer, we expect elapsed time to match real time
    // This method is mainly useful for debugging timer accuracy
    return 0; // During execution, drift is measured at callback time
  }
}

/**
 * Operating mode for the state machine
 */
export type OperatingMode = 'autopilot' | 'playback';

/**
 * State machine interface for managing VPN connection states
 */
export interface IStateMachine {
  /**
   * Get the current connection state
   * @returns The current ConnectionState
   */
  getCurrentState(): ConnectionState;

  /**
   * Get the current VPN region
   * @returns The current region name, or null if not connected
   */
  getCurrentRegion(): string | null;

  /**
   * Transition to a new state
   * @param state - The target ConnectionState
   * @param region - Optional region to set
   */
  transitionTo(state: ConnectionState, region?: string | null): void;

  /**
   * Subscribe an observer to state change notifications
   * @param observer - The observer to subscribe
   */
  subscribe(observer: IStateObserver): void;

  /**
   * Unsubscribe an observer from state change notifications
   * @param observer - The observer to unsubscribe
   */
  unsubscribe(observer: IStateObserver): void;

  /**
   * Set the transition matrix for autonomous transitions
   * @param matrix - The state transition matrix with probabilities and dwell times
   */
  setTransitionMatrix(matrix: StateTransitionMatrix): void;

  /**
   * Set the trace recorder callback for recording transitions
   * @param recorder - Callback function to record trace entries
   */
  setTraceRecorder(recorder: (entry: { timestamp: string; state: ConnectionState; region: string | null }) => void): void;

  /**
   * Start Autopilot mode
   */
  startAutopilot(): void;

  /**
   * Stop autonomous transitions by canceling the scheduled timer
   */
  stopAutonomousTransitions(): void;

  /**
   * Check if autonomous transitions are currently active
   * @returns True if a transition timer is scheduled, false otherwise
   */
  isAutonomousMode(): boolean;

  /**
   * Get the current operating mode
   * @returns The current operating mode ('autopilot' or 'playback')
   */
  getMode(): OperatingMode;

  /**
   * Start Playback mode
   * @param trace - The trace to replay
   * @param loopMode - If true, restart from beginning when trace completes
   */
  startPlayback(trace: Trace, loopMode?: boolean): void;
}

/**
 * StateMachine class implementing the VPN connection state machine
 * Extends EventEmitter for event-driven architecture
 */
export class StateMachine implements IStateMachine {
  private currentState: ConnectionState;
  private currentRegion: string | null;
  private observers: Set<IStateObserver>;
  private transitionEngine: TransitionEngine;
  private transitionMatrix: StateTransitionMatrix | null;
  private traceRecorder: ((entry: { timestamp: string; state: ConnectionState; region: string | null }) => void) | null;
  private mode: OperatingMode;
  private playbackTimer: NodeJS.Timeout | null;
  private playbackPosition: number;
  private playbackTrace: any | null;
  private playbackLoopMode: boolean;

  /**
   * Initialize state machine with Disconnected state and Autopilot mode
   */
  constructor() {
    this.currentState = ConnectionState.Disconnected;
    this.currentRegion = null;
    this.observers = new Set();
    this.transitionEngine = new TransitionEngine();
    this.transitionMatrix = null;
    this.traceRecorder = null;
    this.mode = 'autopilot';
    this.playbackTimer = null;
    this.playbackPosition = 0;
    this.playbackTrace = null;
    this.playbackLoopMode = false;
  }

  /**
   * Get the current connection state
   * @returns The current ConnectionState
   */
  getCurrentState(): ConnectionState {
    return this.currentState;
  }

  /**
   * Get the current VPN region
   * @returns The current region name, or null if not connected
   */
  getCurrentRegion(): string | null {
    return this.currentRegion;
  }

  /**
   * Transition to a new state
   * Emits state change notifications and trace entries when state changes or when
   * Connected region changes (Connected -> Connected with a different region)
   * @param state - The target ConnectionState
   * @param region - Optional region to set (defaults to current region)
   */
  transitionTo(state: ConnectionState, region?: string | null): void {
    const previousState = this.currentState;
    const previousRegion = this.currentRegion;
    const stateChanged = previousState !== state;

    this.currentState = state;

    if (state === ConnectionState.Disconnected) {
      this.currentRegion = null;
    } else if (region !== undefined) {
      this.currentRegion = region;
    } else if (
      this.currentRegion === null &&
      (state === ConnectionState.Connecting ||
       state === ConnectionState.Connected ||
       state === ConnectionState.Reconnecting ||
       state === ConnectionState.DisconnectingToReconnect)
    ) {
      this.currentRegion = this.selectRandomRegion();
    }

    const regionChanged = previousRegion !== this.currentRegion;
    const connectedRegionSwitch =
      previousState === ConnectionState.Connected &&
      state === ConnectionState.Connected &&
      regionChanged;
    const shouldEmitChange = stateChanged || connectedRegionSwitch;

    if (shouldEmitChange) {
      const timestamp = new Date();
      this.observers.forEach(observer => {
        observer.onStateChange(this.currentState, timestamp, this.currentRegion);
      });

      if (this.traceRecorder) {
        this.traceRecorder({
          timestamp: timestamp.toISOString(),
          state: this.currentState,
          region: this.currentRegion
        });
      }
    }
  }

  /**
   * Subscribe an observer to state change notifications
   * @param observer - The observer to subscribe
   */
  subscribe(observer: IStateObserver): void {
    this.observers.add(observer);
  }

  /**
   * Unsubscribe an observer from state change notifications
   * @param observer - The observer to unsubscribe
   */
  unsubscribe(observer: IStateObserver): void {
    this.observers.delete(observer);
  }

  /**
   * Select a random valid region for autopilot mode
   * @returns A random region from VALID_REGIONS
   */
  private selectRandomRegion(): string {
    return VALID_REGIONS[Math.floor(Math.random() * VALID_REGIONS.length)];
  }

  /**
   * Set the transition matrix for autonomous transitions
   * @param matrix - The state transition matrix with probabilities and dwell times
   */
  setTransitionMatrix(matrix: StateTransitionMatrix): void {
    this.transitionMatrix = matrix;
  }

  /**
   * Set the trace recorder callback for recording transitions
   * @param recorder - Callback function to record trace entries
   */
  setTraceRecorder(recorder: (entry: { timestamp: string; state: ConnectionState; region: string | null }) => void): void {
    this.traceRecorder = recorder;
  }

  /**
   * Schedule the next autonomous transition
   * Calculates dwell time, schedules timer, and transitions to next state when timer expires
   * This creates an autonomous transition loop in Autopilot mode
   */
  scheduleNextTransition(): void {
    // Cannot schedule transitions without a transition matrix
    if (!this.transitionMatrix) {
      return;
    }

    // Get transition parameters for current state
    const transitionParams = this.transitionMatrix[this.currentState];

    // Select next state based on probabilities
    const nextState = this.transitionEngine.selectNextState(transitionParams);

    // Calculate dwell time using the transition parameters for current -> next state
    const dwellTimeMs = this.transitionEngine.calculateDwellTime(
      transitionParams[nextState].minDwellTime,
      transitionParams[nextState].maxDwellTime
    );

    // Schedule timer to execute transition
    this.transitionEngine.scheduleTimer(dwellTimeMs, () => {
      this.transitionTo(nextState);
      this.scheduleNextTransition();
    });
  }

  /**
   * Stop autonomous transitions by canceling the scheduled timer
   */
  stopAutonomousTransitions(): void {
    this.transitionEngine.cancelTimer();
  }

  /**
   * Check if autonomous transitions are currently active
   * @returns True if a transition timer is scheduled, false otherwise
   */
  isAutonomousMode(): boolean {
    return this.transitionEngine.isTimerActive();
  }

  /**
   * Get the current operating mode
   * @returns The current operating mode ('autopilot' or 'playback')
   */
  getMode(): OperatingMode {
    return this.mode;
  }

  /**
   * Start Autopilot mode
   * Begins autonomous state transitions based on the configured transition matrix
   * Requires a transition matrix to be set via setTransitionMatrix()
   * 
   * In Autopilot mode:
   * - On state entry, calculates dwell time and schedules timer
   * - On timer expiry, selects next state using probabilities and transitions
   * - Continues autonomous loop until interrupted
   */
  startAutopilot(): void {
    // Set mode to autopilot
    this.mode = 'autopilot';

    // Stop any existing autonomous transitions
    this.stopAutonomousTransitions();

    // Stop any playback timer
    this.stopPlayback();

    // Start the autonomous transition loop
    this.scheduleNextTransition();
  }

  /**
   * Start Playback mode
   * Deterministically replays state transitions from a loaded trace
   *
   * @param trace - The trace to replay
   * @param loopMode - If true, restart from beginning when trace completes; if false, switch to autopilot
   *
   * In Playback mode:
   * - Records initial state to new trace before starting playback
   * - Iterates through trace entries in order
   * - Waits for the correct timestamp before each transition
   * - Transitions to each trace state at the correct time
   * - Records replayed transitions to a new trace
   * - On completion: loops back to start (loop mode) or switches to autopilot (one-shot mode)
   */
  startPlayback(trace: Trace, loopMode: boolean = false): void {
    // Set mode to playback
    this.mode = 'playback';

    // Stop any existing autonomous transitions
    this.stopAutonomousTransitions();

    // Stop any existing playback
    this.stopPlayback();

    // Record initial state to trace before starting playback
    if (this.traceRecorder) {
      const timestamp = new Date();
      this.traceRecorder({
        timestamp: timestamp.toISOString(),
        state: this.currentState,
        region: this.currentRegion
      });
      // Notify observers of the initial state being recorded
      this.observers.forEach(observer => {
        observer.onStateChange(this.currentState, timestamp, this.currentRegion);
      });
    }

    // Store trace and configuration
    this.playbackTrace = trace;
    this.playbackLoopMode = loopMode;
    this.playbackPosition = 0;

    // Start playback from the first entry
    this.scheduleNextPlaybackTransition();
  }

  /**
   * Stop playback mode
   * Cancels any scheduled playback timer
   */
  private stopPlayback(): void {
    if (this.playbackTimer !== null) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
  }

  /**
   * Schedule the next playback transition
   * Calculates the delay until the next trace entry and schedules a timer
   */
  private scheduleNextPlaybackTransition(): void {
    // Check if we have a trace and there are more entries
    if (!this.playbackTrace || this.playbackPosition >= this.playbackTrace.entries.length) {
      // Trace exhausted
      if (this.playbackLoopMode) {
        // Loop mode: restart from position 0
        this.playbackPosition = 0;
        // Immediately schedule the first entry of the loop
        if (this.playbackTrace && this.playbackTrace.entries.length > 0) {
          this.scheduleNextPlaybackTransition();
        }
      } else {
        // One-shot mode: switch to autopilot
        this.startAutopilot();
      }
      return;
    }

    // Get the next entry
    const entry = this.playbackTrace.entries[this.playbackPosition];

    // Calculate delay until this entry's timestamp
    let delayMs: number;
    if (this.playbackPosition === 0) {
      // First entry: use immediate transition (or small delay)
      delayMs = 0;
    } else {
      // Calculate time difference from previous entry
      // Handle wrap-around for loop mode
      const prevIndex = this.playbackPosition - 1;
      const prevEntry = this.playbackTrace.entries[prevIndex];
      const prevTime = new Date(prevEntry.timestamp).getTime();
      const currentTime = new Date(entry.timestamp).getTime();
      delayMs = Math.max(0, currentTime - prevTime);
    }

    // Schedule timer to execute transition
    this.playbackTimer = setTimeout(() => {
      this.transitionTo(entry.state, entry.region);
      this.playbackPosition++;
      this.scheduleNextPlaybackTransition();
    }, delayMs);
  }
}
