import { ConnectionState, TransitionParams, StateTransitionMatrix, VALID_REGIONS, DEFAULT_REGION, Region } from '../state-machine/index.js';

/**
 * Daemon configuration structure
 * All fields are required (strict mode)
 */
export interface DaemonConfig {
  version: string;
  ipc: {
    port: number;
    host: string;
  };
  simulation: {
    transitions: StateTransitionMatrix;
    probabilityTolerance: number;
  };
}

/**
 * Client configuration structure
 * IPC settings only for CLI client
 */
export interface ClientConfig {
  version: string;
  ipc: {
    port: number;
    host: string;
  };
  output?: {
    format: 'text' | 'json';
  };
}

/**
 * @deprecated Use DaemonConfig or ClientConfig instead
 * Legacy simulator configuration structure for backward compatibility
 */
export interface SimulatorConfig {
  version: string;
  ipc: {
    port: number;
    host: string;
  };
  transitions: StateTransitionMatrix;
  regions: Region[];
  defaultRegion: Region;
  probabilityTolerance: number;
}

/**
 * Validation result for transition matrix
 */
export interface ValidationResult {
  /** Whether the matrix is valid */
  isValid: boolean;
  /** Array of error messages if invalid */
  errors: string[];
}

/**
 * Configuration manager interface for simulation parameters
 */
export interface IConfigurationManager {
  /**
   * Get transition parameters for a specific state transition
   * @param from - Source connection state
   * @param to - Target connection state
   * @returns Transition parameters (probability, min/max dwell time)
   */
  getTransitionParams(from: ConnectionState, to: ConnectionState): TransitionParams;

  /**
   * Set transition parameters for a specific state transition
   * @param from - Source connection state
   * @param to - Target connection state
   * @param params - Transition parameters to set
   * @returns True if parameters were set successfully, false if validation failed
   */
  setTransitionParams(from: ConnectionState, to: ConnectionState, params: TransitionParams): boolean;

  /**
   * Validate the entire transition matrix
   * Checks that probabilities sum to 1.0 (±0.01) for each state
   * @returns Validation result with errors if invalid
   */
  validateMatrix(): ValidationResult;

  /**
   * Save daemon configuration to a file
   * @param filepath - Path to save configuration file
   */
  saveDaemonConfig(filepath: string): Promise<void>;

  /**
   * @deprecated Use saveDaemonConfig() instead
   * Save configuration to a file (for backward compatibility)
   * @param filepath - Path to save configuration file
   */
  saveConfig(filepath: string): Promise<void>;

  /**
   * Load configuration from a file
   * Supports both legacy and new formats
   * @param filepath - Path to load configuration file from
   * @param migrateFrom - Optional path to old config file for migration
   */
  loadConfig(filepath: string, migrateFrom?: string): Promise<void>;

  /**
   * Ensure daemon configuration file exists, create default if not
   * @param filepath - Path to config file
   * @param migrateFrom - Optional path to old config file for migration
   */
  ensureDaemonConfigFile(filepath: string, migrateFrom?: string): Promise<void>;

  /**
   * @deprecated Use ensureDaemonConfigFile() instead
   * Ensure configuration file exists, create default if not
   * @param filepath - Path to config file
   * @param migrateFrom - Optional path to old config file for migration
   */
  ensureConfigFile(filepath: string, migrateFrom?: string): Promise<void>;

  /**
   * @deprecated Use getDefaultDaemonConfig() instead
   * Get complete default configuration (for backward compatibility)
   * @returns Default simulator configuration
   */
  getDefaultConfig(): SimulatorConfig;

  /**
   * Get default daemon configuration
   * @returns Default daemon configuration
   */
  getDefaultDaemonConfig(): DaemonConfig;

  /**
   * Get default client configuration
   * @returns Default client configuration
   */
  getDefaultClientConfig(): ClientConfig;

  /**
   * Get IPC settings from the last loaded daemon configuration (or defaults before load)
   */
  getDaemonIpc(): { host: string; port: number };

  /**
   * Probability sum tolerance used by validateMatrix and loadConfig (from daemon config or default)
   */
  getProbabilityTolerance(): number;
}

/** Default allowed deviation from 1.0 for outgoing probability sums per state */
export const DEFAULT_PROBABILITY_TOLERANCE = 0.01;

/**
 * Resolve and validate probabilityTolerance from config JSON.
 */
export function resolveProbabilityTolerance(raw: unknown): number {
  if (raw === undefined || raw === null) {
    return DEFAULT_PROBABILITY_TOLERANCE;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > 1) {
    throw new Error(
      `Error: Invalid simulation.probabilityTolerance ${String(raw)} (must be a number with 0 < value <= 1)`
    );
  }
  return raw;
}

/**
 * Configuration manager implementation
 * Manages simulation parameters including transition matrix
 */
export class ConfigurationManager implements IConfigurationManager {
  private transitionMatrix: StateTransitionMatrix;
  private daemonIpc: { host: string; port: number };
  private probabilityTolerance: number;

  constructor() {
    this.transitionMatrix = this.createDefaultMatrix();
    const defaults = this.getDefaultDaemonConfig();
    this.daemonIpc = { host: defaults.ipc.host, port: defaults.ipc.port };
    this.probabilityTolerance = defaults.simulation.probabilityTolerance;
  }

  getProbabilityTolerance(): number {
    return this.probabilityTolerance;
  }

  /**
   * IPC settings from loaded daemon config file (defaults until loadConfig runs)
   */
  getDaemonIpc(): { host: string; port: number } {
    return { ...this.daemonIpc };
  }

  /**
   * Create default transition matrix with probabilities summing to 1.0
   * Provides sensible defaults for realistic VPN simulation
   */
  private createDefaultMatrix(): StateTransitionMatrix {
    const allStates = Object.values(ConnectionState);
    const matrix: Partial<StateTransitionMatrix> = {};

    // Default parameters for each state
    const defaults: Record<ConnectionState, Record<ConnectionState, TransitionParams>> = {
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
        [ConnectionState.Disconnected]: { probability: 0.05, minDwellTime: 1, maxDwellTime: 3 },
        [ConnectionState.Connecting]: { probability: 0.1, minDwellTime: 1, maxDwellTime: 3 },
        [ConnectionState.Connected]: { probability: 0.85, minDwellTime: 2, maxDwellTime: 5 },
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
        [ConnectionState.Disconnected]: { probability: 0.1, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.1, minDwellTime: 2, maxDwellTime: 10 },
        [ConnectionState.Reconnecting]: { probability: 0.8, minDwellTime: 1, maxDwellTime: 3 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      },
      [ConnectionState.Reconnecting]: {
        [ConnectionState.Disconnected]: { probability: 0.05, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 0.85, minDwellTime: 2, maxDwellTime: 8 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.1, minDwellTime: 2, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      },
      [ConnectionState.DisconnectingToReconnect]: {
        [ConnectionState.Disconnected]: { probability: 0.05, minDwellTime: 1, maxDwellTime: 3 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.9, minDwellTime: 1, maxDwellTime: 3 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.05, minDwellTime: 1, maxDwellTime: 2 },
        [ConnectionState.Disconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 }
      },
      [ConnectionState.Disconnecting]: {
        [ConnectionState.Disconnected]: { probability: 0.95, minDwellTime: 1, maxDwellTime: 3 },
        [ConnectionState.Connecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Connected]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Interrupted]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Reconnecting]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.DisconnectingToReconnect]: { probability: 0.0, minDwellTime: 1, maxDwellTime: 5 },
        [ConnectionState.Disconnecting]: { probability: 0.05, minDwellTime: 1, maxDwellTime: 2 }
      }
    };

    // Build matrix
    for (const from of allStates) {
      matrix[from] = defaults[from];
    }

    return matrix as StateTransitionMatrix;
  }

  /**
   * Get transition parameters for a specific state transition
   */
  getTransitionParams(from: ConnectionState, to: ConnectionState): TransitionParams {
    return this.transitionMatrix[from][to];
  }

  /**
   * Get the entire transition matrix
   * @returns The complete state transition matrix
   */
  getTransitionMatrix(): StateTransitionMatrix {
    return this.transitionMatrix;
  }

  /**
   * Set transition parameters for a specific state transition
   * Validates individual parameter constraints but does not enforce matrix-wide constraints
   * Use validateMatrix() to check overall matrix validity
   */
  setTransitionParams(from: ConnectionState, to: ConnectionState, params: TransitionParams): boolean {
    // Validate parameter values
    if (params.probability < 0.0 || params.probability > 1.0) {
      return false;
    }
    if (params.minDwellTime <= 0 || params.maxDwellTime <= 0) {
      return false;
    }
    if (params.minDwellTime >= params.maxDwellTime) {
      return false;
    }

    // Set parameters (allow temporarily invalid matrix states)
    this.transitionMatrix[from][to] = params;

    return true;
  }

  /**
   * Validate the entire transition matrix
   * Checks that probabilities sum to 1.0 (±probabilityTolerance) for each state
   */
  validateMatrix(): ValidationResult {
    const errors: string[] = [];
    const allStates = Object.values(ConnectionState);

    for (const from of allStates) {
      let sum = 0.0;
      for (const to of allStates) {
        const params = this.transitionMatrix[from][to];
        sum += params.probability;

        // Validate individual parameter constraints
        if (params.probability < 0.0 || params.probability > 1.0) {
          errors.push(`State '${from}' → '${to}': Invalid probability ${params.probability} (must be 0.0-1.0)`);
        }
        if (params.minDwellTime <= 0 || params.maxDwellTime <= 0) {
          errors.push(`State '${from}' → '${to}': Dwell times must be positive`);
        }
        if (params.minDwellTime >= params.maxDwellTime) {
          errors.push(`State '${from}' → '${to}': minDwellTime (${params.minDwellTime}) must be less than maxDwellTime (${params.maxDwellTime})`);
        }
      }

      // Check probability sum
      if (Math.abs(sum - 1.0) > this.probabilityTolerance) {
        errors.push(
          `State '${from}': Outgoing probabilities sum to ${sum.toFixed(4)} (expected 1.0 ±${this.probabilityTolerance})`
        );
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Save daemon configuration to a file
   * Writes the daemon configuration object to a JSON file
   * @param filepath - Path to save configuration file
   * @throws Error if file I/O fails (permission denied, disk full, etc.)
   */
  async saveDaemonConfig(filepath: string): Promise<void> {
    const fs = await import('fs/promises');

    const config: DaemonConfig = {
      version: '1.0',
      ipc: {
        port: this.daemonIpc.port,
        host: this.daemonIpc.host,
      },
      simulation: {
        transitions: this.transitionMatrix,
        probabilityTolerance: this.probabilityTolerance
      }
    };

    try {
      await fs.writeFile(filepath, JSON.stringify(config, null, 2), 'utf-8');
    } catch (error: any) {
      // Handle file I/O errors
      if (error.code === 'ENOENT') {
        throw new Error(`Error: Directory not found for path: ${filepath}`);
      } else if (error.code === 'EACCES' || error.code === 'EPERM') {
        throw new Error(`Error: Permission denied: ${filepath}`);
      } else if (error.code === 'ENOSPC') {
        throw new Error(`Error: No space left on device`);
      } else {
        throw new Error(`Error: Failed to save configuration: ${error.message}`);
      }
    }
  }

  /**
   * @deprecated Use saveDaemonConfig() instead
   * Save configuration to a file (for backward compatibility)
   */
  async saveConfig(filepath: string): Promise<void> {
    await this.saveDaemonConfig(filepath);
  }

  /**
   * Load configuration from a file
   * Reads and validates a JSON configuration file, then updates the transition matrix
   * Supports both legacy format (transitions at root) and new format (transitions under simulation)
   * @param filepath - Path to load configuration file from
   * @param migrateFrom - Optional path to old config file for migration
   * @throws Error if file not found, malformed JSON, or validation fails
   */
  async loadConfig(filepath: string, migrateFrom?: string): Promise<void> {
    await this.ensureDaemonConfigFile(filepath, migrateFrom);

    const fs = await import('fs/promises');

    let fileContent: string;

    try {
      fileContent = await fs.readFile(filepath, 'utf-8');
    } catch (error: any) {
      if (error.code === 'EACCES' || error.code === 'EPERM') {
        throw new Error(`Error: Permission denied: ${filepath}`);
      } else {
        throw new Error(`Error: Failed to read configuration: ${error.message}`);
      }
    }

    let config: any;

    try {
      config = JSON.parse(fileContent);
    } catch (error: any) {
      throw new Error(`Error: Failed to parse configuration file: Invalid JSON`);
    }

    // Handle version compatibility
    if (config.version !== '1.0') {
      throw new Error(`Error: Configuration file version ${config.version} not supported (current version: 1.0)`);
    }

    // IPC (daemon bind settings)
    const ipcSection = config.ipc;
    if (!ipcSection || typeof ipcSection.port !== 'number' || typeof ipcSection.host !== 'string') {
      throw new Error(`Error: Missing or invalid 'ipc' in configuration file`);
    }
    if (ipcSection.port < 1 || ipcSection.port > 65535) {
      throw new Error(`Error: Invalid ipc.port ${ipcSection.port} (must be 1-65535)`);
    }
    if (ipcSection.host.trim() === '') {
      throw new Error(`Error: Invalid ipc.host (must be non-empty)`);
    }
    this.daemonIpc = { host: ipcSection.host, port: ipcSection.port };

    this.probabilityTolerance = resolveProbabilityTolerance(
      config.simulation?.probabilityTolerance ?? config.probabilityTolerance
    );

    // Extract transitions - handle both old and new format
    const transitions = config.simulation?.transitions || config.transitions;

    if (!transitions) {
      throw new Error(`Error: Missing transitions in configuration file`);
    }

    const allStates = Object.values(ConnectionState);

    for (const state of allStates) {
      for (const toState of allStates) {
        const params = transitions[state][toState];

        if (typeof params.probability !== 'number') {
          throw new Error(`Error: Transition '${state}' → '${toState}': Missing or invalid 'probability' field`);
        }
        if (typeof params.minDwellTime !== 'number') {
          throw new Error(`Error: Transition '${state}' → '${toState}': Missing or invalid 'minDwellTime' field`);
        }
        if (typeof params.maxDwellTime !== 'number') {
          throw new Error(`Error: Transition '${state}' → '${toState}': Missing or invalid 'maxDwellTime' field`);
        }

        // Validate probability range (0.0 to 1.0)
        if (params.probability < 0.0 || params.probability > 1.0) {
          throw new Error(`Error: Transition '${state}' → '${toState}': Invalid probability ${params.probability} (must be 0.0-1.0)`);
        }

        // Validate dwell times are positive
        if (params.minDwellTime <= 0 || params.maxDwellTime <= 0) {
          throw new Error(`Error: Transition '${state}' → '${toState}': Dwell times must be positive`);
        }

        // Validate minDwellTime < maxDwellTime
        if (params.minDwellTime >= params.maxDwellTime) {
          throw new Error(`Error: Transition '${state}' → '${toState}': minDwellTime (${params.minDwellTime}) must be less than maxDwellTime (${params.maxDwellTime})`);
        }
      }
    }

    // Validate probability sums for each state
    for (const state of allStates) {
      let sum = 0.0;
      for (const toState of allStates) {
        sum += transitions[state][toState].probability;
      }

      if (Math.abs(sum - 1.0) > this.probabilityTolerance) {
        throw new Error(
          `Error: State '${state}': Outgoing probabilities sum to ${sum.toFixed(4)} (expected 1.0 ±${this.probabilityTolerance})`
        );
      }
    }

    // All validations passed, update the transition matrix
    this.transitionMatrix = transitions as StateTransitionMatrix;
  }

  /**
   * Ensure daemon configuration file exists, create default if not
   * Supports migration from old config file format
   */
  async ensureDaemonConfigFile(filepath: string, migrateFrom?: string): Promise<void> {
    const fs = await import('fs/promises');
    const path = await import('path');

    try {
      await fs.access(filepath);
    } catch {
      if (migrateFrom) {
        try {
          await fs.access(migrateFrom);
          process.stderr.write(`Migrating configuration from ${migrateFrom} to ${filepath}\n`);
          const oldContent = await fs.readFile(migrateFrom, 'utf-8');
          const oldConfig = JSON.parse(oldContent);
          const newConfig = this.migrateOldConfig(oldConfig);

          const dir = path.dirname(filepath);
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(filepath, JSON.stringify(newConfig, null, 2), 'utf-8');
          process.stderr.write(`Old configuration kept at ${migrateFrom}\n`);
          return;
        } catch {
          // Old config doesn't exist or can't be read, continue
        }
      }

      const dir = path.dirname(filepath);
      await fs.mkdir(dir, { recursive: true });
      const defaultConfig = this.getDefaultDaemonConfig();
      await fs.writeFile(filepath, JSON.stringify(defaultConfig, null, 2), 'utf-8');
    }
  }

  /**
   * @deprecated Use ensureDaemonConfigFile() instead
   * Ensure configuration file exists, create default if not
   */
  async ensureConfigFile(filepath: string, migrateFrom?: string): Promise<void> {
    await this.ensureDaemonConfigFile(filepath, migrateFrom);
  }

  /**
   * @deprecated Use getDefaultDaemonConfig() instead
   * Get complete default configuration (for backward compatibility)
   */
  getDefaultConfig(): SimulatorConfig {
    return {
      version: '1.0',
      ipc: {
        port: 19521,
        host: '127.0.0.1'
      },
      transitions: this.createDefaultMatrix(),
      regions: VALID_REGIONS.slice(),
      defaultRegion: DEFAULT_REGION,
      probabilityTolerance: this.probabilityTolerance
    };
  }

  /**
   * Get default daemon configuration
   */
  getDefaultDaemonConfig(): DaemonConfig {
    return {
      version: '1.0',
      ipc: {
        port: 19521,
        host: '127.0.0.1'
      },
      simulation: {
        transitions: this.createDefaultMatrix(),
        probabilityTolerance: DEFAULT_PROBABILITY_TOLERANCE
      }
    };
  }

  /**
   * Get default client configuration
   */
  getDefaultClientConfig(): ClientConfig {
    return {
      version: '1.0',
      ipc: {
        port: 19521,
        host: '127.0.0.1'
      },
      output: {
        format: 'text'
      }
    };
  }

  /**
   * Migrate old config format to new structure
   * Handles migration from legacy SimulatorConfig to new DaemonConfig
   */
  private migrateOldConfig(oldConfig: any): DaemonConfig {
    const defaultConfig = this.getDefaultDaemonConfig();

    // Extract transitions from old format
    const oldTransitions = oldConfig.transitions || oldConfig.simulation?.transitions;

    return {
      version: oldConfig.version || defaultConfig.version,
      ipc: {
        port: oldConfig.ipc?.port || defaultConfig.ipc.port,
        host: oldConfig.ipc?.host || defaultConfig.ipc.host
      },
      simulation: {
        transitions: oldTransitions || defaultConfig.simulation.transitions,
        probabilityTolerance: oldConfig.probabilityTolerance || oldConfig.simulation?.probabilityTolerance || defaultConfig.simulation.probabilityTolerance
      }
    };
  }
}