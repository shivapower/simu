import { ConnectionState, TransitionParams, StateTransitionMatrix, IStateMachine, StateMachine, TransitionEngine } from './index';

export const ALL_STATES = Object.values(ConnectionState) as ConnectionState[];

export const VALID_TRANSITION_MATRIX: StateTransitionMatrix = {
  [ConnectionState.Disconnected]: {
    [ConnectionState.Disconnected]: { probability: 0.7, minDwellTime: 5, maxDwellTime: 30 },
    [ConnectionState.Connecting]: { probability: 0.3, minDwellTime: 2, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
  },
  [ConnectionState.Connecting]: {
    [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
  },
  [ConnectionState.Connected]: {
    [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 0.85, minDwellTime: 60, maxDwellTime: 300 },
    [ConnectionState.Interrupted]: { probability: 0.1, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.05, minDwellTime: 2, maxDwellTime: 5 }
  },
  [ConnectionState.Interrupted]: {
    [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
  },
  [ConnectionState.Reconnecting]: {
    [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
  },
  [ConnectionState.DisconnectingToReconnect]: {
    [ConnectionState.Disconnected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connecting]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
  },
  [ConnectionState.Disconnecting]: {
    [ConnectionState.Disconnected]: { probability: 1.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
    [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
  }
};

export function createMockStateMachine(
  _initialState: ConnectionState = ConnectionState.Disconnected,
  _matrix: StateTransitionMatrix = VALID_TRANSITION_MATRIX
): IStateMachine {
  return new StateMachine();
}

export function createTransitionEngine(
  _initialState: ConnectionState = ConnectionState.Disconnected,
  _matrix: StateTransitionMatrix = VALID_TRANSITION_MATRIX
): TransitionEngine {
  return new TransitionEngine();
}

export function validateMatrixProbabilities(matrix: StateTransitionMatrix): boolean {
  for (const from of ALL_STATES) {
    let sum = 0.0;
    for (const to of ALL_STATES) {
      sum += matrix[from][to].probability;
    }
    if (Math.abs(sum - 1.0) > 0.01) {
      return false;
    }
  }
  return true;
}

export function validateMatrixDwellTimes(matrix: StateTransitionMatrix): boolean {
  for (const from of ALL_STATES) {
    for (const to of ALL_STATES) {
      const params = matrix[from][to];
      if (params.minDwellTime <= 0 || params.maxDwellTime <= 0) {
        return false;
      }
      if (params.minDwellTime >= params.maxDwellTime) {
        return false;
      }
    }
  }
  return true;
}

export interface TestObserver {
  transitions: Array<{ from: ConnectionState; to: ConnectionState; timestamp: number }>;
  onStateChange: (from: ConnectionState, to: ConnectionState) => void;
}

export function createTestObserver(): TestObserver {
  const observer: TestObserver = {
    transitions: [],
    onStateChange(from: ConnectionState, to: ConnectionState) {
      observer.transitions.push({ from, to, timestamp: Date.now() });
    }
  };
  return observer;
}
