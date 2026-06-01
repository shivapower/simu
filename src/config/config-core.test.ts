import { describe, it, expect, beforeEach } from 'vitest';
import { ConfigurationManager } from './index';
import { ConnectionState, TransitionParams } from '../state-machine/index.js';

describe('ConfigurationManager', () => {
  let configManager: ConfigurationManager;

  beforeEach(() => {
    configManager = new ConfigurationManager();
  });

  describe('Default Matrix', () => {
    it('should initialize with valid default transition matrix', () => {
      const validation = configManager.validateMatrix();
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should have probabilities summing to 1.0 for each state', () => {
      const allStates = Object.values(ConnectionState);

      for (const from of allStates) {
        let sum = 0.0;
        for (const to of allStates) {
          const params = configManager.getTransitionParams(from, to);
          sum += params.probability;
        }
        expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(0.01);
      }
    });

    it('should have valid dwell times for all transitions', () => {
      const allStates = Object.values(ConnectionState);

      for (const from of allStates) {
        for (const to of allStates) {
          const params = configManager.getTransitionParams(from, to);
          expect(params.minDwellTime).toBeGreaterThan(0);
          expect(params.maxDwellTime).toBeGreaterThan(0);
          expect(params.minDwellTime).toBeLessThan(params.maxDwellTime);
        }
      }
    });
  });

  describe('getTransitionParams', () => {
    it('should return transition parameters for valid state pair', () => {
      const params = configManager.getTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting
      );

      expect(params).toBeDefined();
      expect(params.probability).toBeGreaterThanOrEqual(0.0);
      expect(params.probability).toBeLessThanOrEqual(1.0);
      expect(params.minDwellTime).toBeGreaterThan(0);
      expect(params.maxDwellTime).toBeGreaterThan(params.minDwellTime);
    });

    it('should return self-transition parameters', () => {
      const params = configManager.getTransitionParams(
        ConnectionState.Connected,
        ConnectionState.Connected
      );

      expect(params).toBeDefined();
      expect(params.probability).toBeGreaterThanOrEqual(0.0);
    });
  });

  describe('setTransitionParams', () => {
    it('should set valid transition parameters', () => {
      const result1 = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Disconnected,
        { probability: 0.0, minDwellTime: 5, maxDwellTime: 30 }
      );

      const result2 = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        { probability: 1.0, minDwellTime: 2, maxDwellTime: 5 }
      );

      expect(result1).toBe(true);
      expect(result2).toBe(true);

      const params = configManager.getTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting
      );
      expect(params.probability).toBe(1.0);
      expect(params.minDwellTime).toBe(2);
      expect(params.maxDwellTime).toBe(5);
    });

    it('should reject negative probability', () => {
      const result = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        { probability: -0.1, minDwellTime: 2, maxDwellTime: 5 }
      );

      expect(result).toBe(false);
    });

    it('should reject probability greater than 1.0', () => {
      const result = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        { probability: 1.5, minDwellTime: 2, maxDwellTime: 5 }
      );

      expect(result).toBe(false);
    });

    it('should reject minDwellTime >= maxDwellTime', () => {
      const result = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        { probability: 0.3, minDwellTime: 10, maxDwellTime: 5 }
      );

      expect(result).toBe(false);
    });

    it('should reject zero or negative dwell times', () => {
      const result1 = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        { probability: 0.3, minDwellTime: 0, maxDwellTime: 5 }
      );

      const result2 = configManager.setTransitionParams(
        ConnectionState.Disconnected,
        ConnectionState.Connecting,
        { probability: 0.3, minDwellTime: 2, maxDwellTime: -5 }
      );

      expect(result1).toBe(false);
      expect(result2).toBe(false);
    });
  });

  describe('validateMatrix', () => {
    it('should validate default matrix as valid', () => {
      const validation = configManager.validateMatrix();
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should detect probability sum mismatch', () => {
      const brokenManager = new ConfigurationManager();
      (brokenManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Connecting] = {
        probability: 0.5,
        minDwellTime: 2,
        maxDwellTime: 5
      };

      const validation = brokenManager.validateMatrix();
      expect(validation.isValid).toBe(false);
      expect(validation.errors.length).toBeGreaterThan(0);
      expect(validation.errors.some(e => e.includes('Disconnected'))).toBe(true);
      expect(validation.errors.some(e => e.includes('sum to'))).toBe(true);
    });

    it('should detect invalid probability values', () => {
      const brokenManager = new ConfigurationManager();
      (brokenManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Disconnected] = {
        probability: -0.1,
        minDwellTime: 5,
        maxDwellTime: 30
      };

      const validation = brokenManager.validateMatrix();
      expect(validation.isValid).toBe(false);
      expect(validation.errors.length).toBeGreaterThan(0);
    });

    it('should detect invalid dwell times', () => {
      const brokenManager = new ConfigurationManager();
      (brokenManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Connecting] = {
        probability: 0.3,
        minDwellTime: 10,
        maxDwellTime: 5
      };

      const validation = brokenManager.validateMatrix();
      expect(validation.isValid).toBe(false);
      expect(validation.errors.length).toBeGreaterThan(0);
    });

    it('should use loaded probabilityTolerance for sum validation', () => {
      const looseManager = new ConfigurationManager();
      (looseManager as any).probabilityTolerance = 0.06;
      (looseManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Disconnected] = {
        probability: 0.66,
        minDwellTime: 5,
        maxDwellTime: 30,
      };
      (looseManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Connecting] = {
        probability: 0.28,
        minDwellTime: 2,
        maxDwellTime: 5,
      };

      expect(looseManager.validateMatrix().isValid).toBe(true);

      const strictManager = new ConfigurationManager();
      (strictManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Disconnected] =
        (looseManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Disconnected];
      (strictManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Connecting] =
        (looseManager as any).transitionMatrix[ConnectionState.Disconnected][ConnectionState.Connecting];

      expect(strictManager.validateMatrix().isValid).toBe(false);
    });
  });

  describe('getTransitionMatrix', () => {
    it('should return the current transition matrix', () => {
      const matrix = configManager.getTransitionMatrix();
      expect(matrix).toBeDefined();
      expect(Object.keys(matrix)).toHaveLength(7);
      expect(matrix[ConnectionState.Disconnected]).toBeDefined();
    });

    it('should return the same reference (implementation detail)', () => {
      const matrix1 = configManager.getTransitionMatrix();
      const matrix2 = configManager.getTransitionMatrix();

      // Current implementation returns the same reference, not a copy
      expect(matrix1).toBe(matrix2);

      // Modifications to one reference affect the other
      matrix1[ConnectionState.Disconnected][ConnectionState.Connecting].probability = 0.99;

      const matrix3 = configManager.getTransitionMatrix();
      expect(matrix3[ConnectionState.Disconnected][ConnectionState.Connecting].probability).toBe(0.99);
    });
  });

  describe('loadConfig', () => {
    it('should load a valid configuration file', async () => {
      const allStates = Object.values(ConnectionState);
      const newMatrix: any = {};

      const equalProb = 1.0 / 7;
      for (const from of allStates) {
        newMatrix[from] = {};
        for (const to of allStates) {
          newMatrix[from][to] = {
            probability: equalProb,
            minDwellTime: 1,
            maxDwellTime: 2
          };
        }
      }

      const tempDir = `/tmp/test-config-set-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const tempFile = `${tempDir}/config.json`;

      // Create temporary directory
      await import('fs/promises').then(fs => fs.mkdir(tempDir, { recursive: true }));

      // Create a valid config file
      const validConfig = {
        version: '1.0',
        ipc: { port: 19521, host: '127.0.0.1' },
        transitions: newMatrix,
        regions: ['usa-new-york-1', 'germany-frankfurt-1', 'japan-tokyo-1', 'uk-london-1', 'singapore-1'],
        defaultRegion: 'usa-new-york-1',
        probabilityTolerance: 0.01
      };
      await import('fs/promises').then(fs => fs.writeFile(tempFile, JSON.stringify(validConfig, null, 2)));

      const newConfigManager = new ConfigurationManager();
      await newConfigManager.loadConfig(tempFile);

      const validation = newConfigManager.validateMatrix();
      expect(validation.isValid).toBe(true);

      // Cleanup
      await import('fs/promises').then(fs => fs.rm(tempDir, { recursive: true, force: true }));
    });

    it('should load probabilityTolerance from configuration file', async () => {
      const matrix = JSON.parse(JSON.stringify(configManager.getTransitionMatrix()));
      matrix[ConnectionState.Disconnected][ConnectionState.Disconnected].probability = 0.66;
      matrix[ConnectionState.Disconnected][ConnectionState.Connecting].probability = 0.28;

      const tempDir = `/tmp/test-config-tolerance-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const tempFile = `${tempDir}/config.json`;
      await import('fs/promises').then(fs => fs.mkdir(tempDir, { recursive: true }));

      const looseConfig = {
        version: '1.0',
        ipc: { port: 19521, host: '127.0.0.1' },
        simulation: {
          transitions: matrix,
          probabilityTolerance: 0.06,
        },
      };
      await import('fs/promises').then(fs => fs.writeFile(tempFile, JSON.stringify(looseConfig, null, 2)));

      const loaded = new ConfigurationManager();
      await loaded.loadConfig(tempFile);
      expect(loaded.getProbabilityTolerance()).toBe(0.06);
      expect(loaded.validateMatrix().isValid).toBe(true);

      const tightConfig = { ...looseConfig, simulation: { ...looseConfig.simulation, probabilityTolerance: 0.01 } };
      await import('fs/promises').then(fs => fs.writeFile(tempFile, JSON.stringify(tightConfig, null, 2)));
      const strict = new ConfigurationManager();
      await expect(strict.loadConfig(tempFile)).rejects.toThrow(/expected 1.0/);

      await import('fs/promises').then(fs => fs.rm(tempDir, { recursive: true, force: true }));
    });

    it('should load daemon ipc settings from configuration file', async () => {
      const allStates = Object.values(ConnectionState);
      const newMatrix: Record<string, Record<string, { probability: number; minDwellTime: number; maxDwellTime: number }>> = {};
      const equalProb = 1.0 / 7;
      for (const from of allStates) {
        newMatrix[from] = {};
        for (const to of allStates) {
          newMatrix[from][to] = { probability: equalProb, minDwellTime: 1, maxDwellTime: 2 };
        }
      }

      const tempDir = `/tmp/test-config-ipc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const tempFile = `${tempDir}/config.json`;
      const fs = await import('fs/promises');
      await fs.mkdir(tempDir, { recursive: true });

      const validConfig = {
        version: '1.0',
        ipc: { port: 19876, host: '127.0.0.2' },
        simulation: {
          transitions: newMatrix,
          probabilityTolerance: 0.01,
        },
      };
      await fs.writeFile(tempFile, JSON.stringify(validConfig, null, 2));

      const manager = new ConfigurationManager();
      await manager.loadConfig(tempFile);
      expect(manager.getDaemonIpc()).toEqual({ port: 19876, host: '127.0.0.2' });

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should reject invalid configuration file', async () => {
      const tempDir = `/tmp/test-config-invalid-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const tempFile = `${tempDir}/config.json`;

      // Create temporary directory
      await import('fs/promises').then(fs => fs.mkdir(tempDir, { recursive: true }));

      // Create an invalid config file (version 2.0)
      const validMatrix = configManager.getTransitionMatrix();
      const invalidConfig = {
        version: '2.0',
        ipc: { port: 19521, host: '127.0.0.1' },
        simulation: {
          transitions: validMatrix,
          probabilityTolerance: 0.01
        }
      };
      await import('fs/promises').then(fs => fs.writeFile(tempFile, JSON.stringify(invalidConfig, null, 2)));

      const newConfigManager = new ConfigurationManager();
      await expect(newConfigManager.loadConfig(tempFile)).rejects.toThrow();

      await import('fs/promises').then(fs => fs.rm(tempDir, { recursive: true, force: true }));
    });

    it('should throw error when required field is missing', async () => {
      const tempDir = `/tmp/test-config-missing-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const tempFile = `${tempDir}/config.json`;

      await import('fs/promises').then(fs => fs.mkdir(tempDir, { recursive: true }));

      const incompleteConfig = {
        version: '1.0',
        ipc: { port: 19521, host: '127.0.0.1' }
      };

      await import('fs/promises').then(fs => fs.writeFile(tempFile, JSON.stringify(incompleteConfig), 'utf-8'));

      const newConfigManager = new ConfigurationManager();
      await expect(newConfigManager.loadConfig(tempFile)).rejects.toThrow('transitions');

      await import('fs/promises').then(fs => fs.rm(tempDir, { recursive: true, force: true }));
    });

    it('should create default config when file does not exist', async () => {
      const tempDir = `/tmp/test-config-create-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const tempFile = `${tempDir}/config.json`;

      await import('fs/promises').then(fs => fs.mkdir(tempDir, { recursive: true }));

      const newConfigManager = new ConfigurationManager();
      await newConfigManager.ensureDaemonConfigFile(tempFile);

      const fs = await import('fs/promises');
      const content = await fs.readFile(tempFile, 'utf-8');
      const config = JSON.parse(content);

      expect(config.version).toBe('1.0');
      expect(config.ipc.port).toBe(19521);
      expect(config.ipc.host).toBe('127.0.0.1');
      expect(config.simulation.transitions).toBeDefined();
      expect(config.simulation.probabilityTolerance).toBe(0.01);

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should migrate old config to new structure', async () => {
      const tempDir = `/tmp/test-config-migrate-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const oldFile = `${tempDir}/old.json`;
      const newFile = `${tempDir}/new.json`;

      await import('fs/promises').then(fs => fs.mkdir(tempDir, { recursive: true }));

      const oldConfig = {
        version: '1.0',
        ipc: { port: 12345, host: '192.168.1.1' },
        transitions: configManager.getTransitionMatrix()
      };

      await import('fs/promises').then(fs => fs.writeFile(oldFile, JSON.stringify(oldConfig), 'utf-8'));

      const newConfigManager = new ConfigurationManager();
      await newConfigManager.ensureDaemonConfigFile(newFile, oldFile);

      const fs = await import('fs/promises');
      const newContent = await fs.readFile(newFile, 'utf-8');
      const newConfig = JSON.parse(newContent);

      expect(newConfig.version).toBe('1.0');
      expect(newConfig.ipc.port).toBe(12345);
      expect(newConfig.ipc.host).toBe('192.168.1.1');
      expect(newConfig.simulation.transitions).toBeDefined();
      expect(newConfig.simulation.probabilityTolerance).toBe(0.01);

      await expect(fs.access(oldFile)).resolves.not.toThrow();
      await fs.rm(tempDir, { recursive: true, force: true });
    });
  });

  describe('getDefaultConfig', () => {
    it('should return complete default configuration', () => {
      const defaultConfig = configManager.getDefaultConfig();

      expect(defaultConfig.version).toBe('1.0');
      expect(defaultConfig.ipc).toBeDefined();
      expect(defaultConfig.ipc.port).toBe(19521);
      expect(defaultConfig.ipc.host).toBe('127.0.0.1');
      expect(defaultConfig.transitions).toBeDefined();
      expect(defaultConfig.regions).toBeDefined();
      expect(defaultConfig.defaultRegion).toBeDefined();
      expect(defaultConfig.probabilityTolerance).toBe(0.01);
    });
  });
});
