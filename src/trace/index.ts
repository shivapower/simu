import { ConnectionState } from '../state-machine/index.js';

/**
 * A single entry in a trace representing a state transition
 */
export interface TraceEntry {
  /** ISO8601 timestamp when the transition occurred */
  timestamp: string;
  /** The connection state after the transition */
  state: ConnectionState;
  /** The VPN region (null if not connected) */
  region: string | null;
}

/**
 * Metadata about a trace
 */
export interface TraceMetadata {
  /** ISO8601 timestamp when the trace was created */
  created: string;
  /** The mode in which the trace was recorded */
  mode: 'autopilot' | 'playback';
}

/**
 * A complete trace containing metadata and state transition entries
 */
export interface Trace {
  /** Version of the trace format (currently "1.0") */
  version: string;
  /** Metadata about the trace */
  metadata: TraceMetadata;
  /** Array of state transition entries */
  entries: TraceEntry[];
}

/**
 * Interface for trace management operations
 */
export interface ITraceManager {
  /**
   * Record a state transition entry to the active trace
   * @param entry - The trace entry to record
   */
  recordEntry(entry: TraceEntry): void;

  /**
   * Save the current trace to a file
   * @param filepath - Path to the file where the trace should be saved
   * @returns Promise that resolves when the trace is saved
   */
  saveTrace(filepath: string): Promise<void>;

  /**
   * Load a trace from a file
   * @param filepath - Path to the file containing the trace
   * @returns Promise that resolves with the loaded trace
   */
  loadTrace(filepath: string): Promise<Trace>;

  /**
   * Get all entries in the current trace
   * @returns Array of trace entries
   */
  getEntries(): TraceEntry[];
}

/**
 * TraceManager class implementing trace recording and management
 * Manages trace recording for both Autopilot and Playback modes
 */
export class TraceManager implements ITraceManager {
  private trace: Trace;

  /**
   * Initialize TraceManager with an empty trace
   */
  constructor() {
    this.trace = {
      version: '1.0',
      metadata: {
        created: new Date().toISOString(),
        mode: 'autopilot'
      },
      entries: []
    };
  }

  /**
   * Record a state transition entry to the active trace
   * Appends the entry to the trace's entries array
   * @param entry - The trace entry to record
   */
  recordEntry(entry: TraceEntry): void {
    this.trace.entries.push(entry);
  }

  /**
   * Save the current trace to a file
   * Writes the trace to a JSON file with proper formatting
   * @param filepath - Path to the file where the trace should be saved
   * @returns Promise that resolves when the trace is saved
   * @throws Error if file I/O fails (permission denied, disk full, etc.)
   */
  async saveTrace(filepath: string): Promise<void> {
    const fs = await import('fs/promises');
    
    try {
      // Write to file with pretty formatting
      await fs.writeFile(filepath, JSON.stringify(this.trace, null, 2), 'utf-8');
    } catch (error: any) {
      // Handle file I/O errors
      if (error.code === 'ENOENT') {
        throw new Error(`Error: Directory not found for path: ${filepath}`);
      } else if (error.code === 'EACCES' || error.code === 'EPERM') {
        throw new Error(`Error: Permission denied: ${filepath}`);
      } else if (error.code === 'ENOSPC') {
        throw new Error(`Error: No space left on device`);
      } else {
        throw new Error(`Error: Failed to save trace: ${error.message}`);
      }
    }
  }

  /**
   * Load a trace from a file
   * Reads and validates a JSON trace file
   * @param filepath - Path to the file containing the trace
   * @returns Promise that resolves with the loaded trace
   * @throws Error if file not found, malformed JSON, or validation fails
   */
  async loadTrace(filepath: string): Promise<Trace> {
    const fs = await import('fs/promises');
    
    let fileContent: string;
    
    try {
      // Read file
      fileContent = await fs.readFile(filepath, 'utf-8');
    } catch (error: any) {
      // Handle file I/O errors
      if (error.code === 'ENOENT') {
        throw new Error(`Error: Trace file not found: ${filepath}`);
      } else if (error.code === 'EACCES' || error.code === 'EPERM') {
        throw new Error(`Error: Permission denied: ${filepath}`);
      } else {
        throw new Error(`Error: Failed to read trace: ${error.message}`);
      }
    }
    
    let trace: any;
    
    try {
      // Parse JSON
      trace = JSON.parse(fileContent);
    } catch (error: any) {
      throw new Error(`Error: Failed to parse trace file: Invalid JSON`);
    }
    
    // Validate version field
    if (!trace.version) {
      throw new Error(`Error: Trace file missing required field 'version'`);
    }
    
    if (trace.version !== '1.0') {
      throw new Error(`Error: Trace file version ${trace.version} not supported (current version: 1.0)`);
    }
    
    // Validate metadata object exists
    if (!trace.metadata || typeof trace.metadata !== 'object') {
      throw new Error(`Error: Trace file missing required field 'metadata'`);
    }
    
    // Validate entries array exists
    if (!Array.isArray(trace.entries)) {
      throw new Error(`Error: Trace file missing required field 'entries' or entries is not an array`);
    }
    
    // Validate each entry
    const validStates = Object.values(ConnectionState);
    
    for (let i = 0; i < trace.entries.length; i++) {
      const entry = trace.entries[i];
      
      // Validate required fields exist
      if (!entry.timestamp) {
        throw new Error(`Error: Trace entry ${i} missing required field 'timestamp'`);
      }
      
      if (!entry.state) {
        throw new Error(`Error: Trace entry ${i} missing required field 'state'`);
      }
      
      if (!('region' in entry)) {
        throw new Error(`Error: Trace entry ${i} missing required field 'region'`);
      }
      
      // Validate state name against ConnectionState enum
      if (!validStates.includes(entry.state)) {
        throw new Error(
          `Error: Trace entry ${i} contains invalid state '${entry.state}'\n` +
          `Valid states: ${validStates.join(', ')}`
        );
      }
      
      // Validate ISO8601 timestamp format
      if (!this.isValidISO8601(entry.timestamp)) {
        throw new Error(
          `Error: Trace entry ${i} has invalid timestamp '${entry.timestamp}'\n` +
          `Expected ISO8601 format`
        );
      }
    }
    
    // All validations passed, return the loaded trace
    return trace as Trace;
  }

  /**
   * Validate ISO8601 timestamp format
   * @param timestamp - Timestamp string to validate
   * @returns True if valid ISO8601 format, false otherwise
   */
  private isValidISO8601(timestamp: string): boolean {
    // ISO8601 format: YYYY-MM-DDTHH:mm:ss.sssZ or with timezone offset
    const iso8601Regex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/;
    
    if (!iso8601Regex.test(timestamp)) {
      return false;
    }
    
    // Verify it's a valid date
    const date = new Date(timestamp);
    return !isNaN(date.getTime());
  }

  /**
   * Get all entries in the current trace
   * @returns Array of trace entries (copy to prevent external modification)
   */
  getEntries(): TraceEntry[] {
    return [...this.trace.entries];
  }

  /**
   * Clear the current trace and start a new one
   * Resets the trace to an empty state with a new creation timestamp
   */
  clearTrace(): void {
    this.trace = {
      version: '1.0',
      metadata: {
        created: new Date().toISOString(),
        mode: 'autopilot'
      },
      entries: []
    };
  }
}
