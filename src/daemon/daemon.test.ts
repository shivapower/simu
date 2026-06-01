import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Daemon, DaemonConfig } from './index.js';
import { IPCServer } from '../ipc/index.js';
import { StateMachine, ConnectionState } from '../state-machine/index.js';
import { TraceManager } from '../trace/index.js';
import { ConfigurationManager } from '../config/index.js';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

describe('Daemon Core Functionality', () => {
  let daemon: Daemon | null;
  let testPort: number;

  beforeEach(() => {
    daemon = null;
    testPort = 19520 + Math.floor(Math.random() * 100);
    delete process.env.EXPRESSVPNCTL_PORT;
  });

  afterEach(async () => {
    if (daemon) {
      try {
        await daemon.stop();
      } catch (error) {
        // Ignore cleanup errors
      }
      daemon = null;
    }
  });

  describe('Initialization', () => {
    it('should initialize with default configuration', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      expect(daemon.isDaemonRunning()).toBe(true);
    });

    it('should initialize with custom configuration', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
        ipcHost: '127.0.0.1',
        configPath: '/tmp/test-simulator-config.json',
      };

      daemon = new Daemon(config);
      await daemon.start();

      expect(daemon.isDaemonRunning()).toBe(true);
    });

    it('should bind IPC port from simulator-daemon.json when no constructor override', async () => {
      const customPort = testPort;
      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'daemon-ipc-config-'));
      const configPath = path.join(tempDir, 'simulator-daemon.json');

      const configManager = new ConfigurationManager();
      await configManager.ensureDaemonConfigFile(configPath);
      const fileConfig = JSON.parse(await fs.readFile(configPath, 'utf-8'));
      fileConfig.ipc.port = customPort;
      await fs.writeFile(configPath, JSON.stringify(fileConfig, null, 2));

      daemon = new Daemon({ configPath });
      await daemon.start();

      expect(daemon.getIPCServer().getServerInfo().port).toBe(customPort);

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should create state machine, trace manager, and config manager', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      expect(daemon.getStateMachine()).toBeInstanceOf(StateMachine);
      expect(daemon.getTraceManager()).toBeInstanceOf(TraceManager);
      expect(daemon.getConfigManager()).toBeInstanceOf(ConfigurationManager);
      expect(daemon.getIPCServer()).toBeInstanceOf(IPCServer);
    });
  });

  describe('Lifecycle Management', () => {
    it('should start daemon and IPC server', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      const ipcServer = daemon.getIPCServer();
      const serverInfo = ipcServer.getServerInfo();

      expect(serverInfo.isRunning).toBe(true);
      expect(serverInfo.port).toBe(testPort);
    });

    it('should stop daemon and IPC server', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      const ipcServer = daemon.getIPCServer();
      expect(ipcServer.getServerInfo().isRunning).toBe(true);

      await daemon.stop();

      expect(daemon.isDaemonRunning()).toBe(false);
      expect(() => daemon.getIPCServer()).toThrow('IPC server is not running');
    });

    it('should handle start when already running', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      // Should not throw when starting already running daemon
      await expect(daemon.start()).resolves.not.toThrow();
    });

    it('should handle stop when not running', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);

      // Should not throw when stopping non-running daemon
      await expect(daemon.stop()).resolves.not.toThrow();
    });
  });

  describe('State Machine Integration', () => {
    it('should configure state machine with transition matrix', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      const stateMachine = daemon.getStateMachine();
      expect(stateMachine).toBeDefined();
    });

    it('should connect trace manager to state machine', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      const stateMachine = daemon.getStateMachine();
      const traceManager = daemon.getTraceManager();

      // Verify that trace manager exists and can get entries
      expect(traceManager).toBeDefined();
      expect(traceManager.getEntries()).toBeDefined();
      expect(Array.isArray(traceManager.getEntries())).toBe(true);

      // Verify state machine is connected to trace recorder by checking components exist
      expect(stateMachine).toBeDefined();
    });
  });

  describe('Configuration Management', () => {
    it('should save configuration to file', async () => {
      const configPath = `/tmp/test-daemon-config-${Date.now()}.json`;
      const config: DaemonConfig = {
        ipcPort: testPort,
        configPath,
      };

      daemon = new Daemon(config);
      await daemon.start();
      await daemon.saveConfig();

      // Verify file exists
      const fileExists = await fs.access(configPath).then(() => true).catch(() => false);
      expect(fileExists).toBe(true);

      // Clean up
      await fs.unlink(configPath);
    });

    it('should load configuration from file', async () => {
      const configPath = `/tmp/test-daemon-config-${Date.now()}.json`;
      const config: DaemonConfig = {
        ipcPort: testPort,
        configPath,
      };

      // Create daemon and save config
      daemon = new Daemon(config);
      await daemon.start();
      await daemon.saveConfig();

      // Create new daemon and load config
      await daemon.stop();
      const newDaemon = new Daemon({ configPath });
      await newDaemon.loadConfig();
      await newDaemon.start();

      expect(newDaemon.isDaemonRunning()).toBe(true);
      await newDaemon.stop();

      // Clean up
      await fs.unlink(configPath);
    });

    it('should create default config when file does not exist', async () => {
      const configPath = `/tmp/test-daemon-auto-config-${Date.now()}.json`;
      const config: DaemonConfig = {
        ipcPort: testPort,
        configPath,
      };

      daemon = new Daemon(config);
      await daemon.loadConfig();

      // Verify file was created
      const fileExists = await fs.access(configPath).then(() => true).catch(() => false);
      expect(fileExists).toBe(true);

      // Verify config structure
      const content = await fs.readFile(configPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.version).toBe('1.0');
      expect(parsed.ipc).toBeDefined();
      expect(parsed.simulation.transitions).toBeDefined();

      await fs.unlink(configPath);
    });
  });

  describe('Trace Management', () => {
    it('should save trace to file', async () => {
      const tracePath = `/tmp/test-daemon-trace-${Date.now()}.json`;
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      // Make some state transitions
      const stateMachine = daemon.getStateMachine();
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');
      stateMachine.transitionTo(ConnectionState.Disconnected);

      // Save trace
      await daemon.saveTrace(tracePath);

      // Verify file exists
      const fileExists = await fs.access(tracePath).then(() => true).catch(() => false);
      expect(fileExists).toBe(true);

      // Clean up
      await fs.unlink(tracePath);
    });

    it('should load trace from file', async () => {
      const tracePath = `/tmp/test-daemon-trace-${Date.now()}.json`;
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      // Create daemon and save trace
      daemon = new Daemon(config);
      await daemon.start();

      const stateMachine = daemon.getStateMachine();
      stateMachine.transitionTo(ConnectionState.Connected, 'usa-new-york-1');

      await daemon.saveTrace(tracePath);
      await daemon.stop();

      // Create new daemon and load trace
      const newDaemon = new Daemon({ ipcPort: testPort });
      await newDaemon.start();
      await newDaemon.loadTrace(tracePath);

      // Verify trace was loaded
      const entries = newDaemon.getTraceManager().getEntries();
      expect(entries.length).toBeGreaterThanOrEqual(1);

      await newDaemon.stop();

      // Clean up
      await fs.unlink(tracePath);
    });

    it('should handle missing trace file gracefully', async () => {
      const tracePath = `/tmp/non-existent-trace-${Date.now()}.json`;
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      // Should throw when loading non-existent trace
      await expect(daemon.loadTrace(tracePath)).rejects.toThrow();
    });
  });

  describe('Signal Handling', () => {
    it('should handle SIGINT signal without saving trace', async () => {
      process.env.NODE_ENV = 'test';

      daemon = new Daemon({ ipcPort: testPort });
      await daemon.start();

      const saveTraceSpy = vi.spyOn(daemon, 'saveTrace');

      daemon.getTraceManager().recordEntry({
        timestamp: new Date().toISOString(),
        state: ConnectionState.Connected,
        region: 'usa-new-york-1',
      });

      process.emit('SIGINT' as NodeJS.Signals, 'SIGINT');
      await new Promise((resolve) => setTimeout(resolve, 200));

      expect(daemon.isDaemonRunning()).toBe(false);
      expect(saveTraceSpy).not.toHaveBeenCalled();

      saveTraceSpy.mockRestore();
      delete process.env.NODE_ENV;
    });

    it('should save trace to trace-sigterm.json on SIGTERM', async () => {
      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'simu-sigterm-'));
      const tempTracePath = path.join(tempDir, 'trace-sigterm.json');
      const entry = {
        timestamp: '2024-01-15T10:00:05.123Z',
        state: ConnectionState.Connected,
        region: 'usa-new-york-1',
      };

      try {
        process.env.NODE_ENV = 'test';

        daemon = new Daemon({ ipcPort: testPort });
        await daemon.start();

        daemon.getTraceManager().recordEntry(entry);

        const saveTraceSpy = vi.spyOn(daemon, 'saveTrace').mockImplementation(async (filepath) => {
          expect(filepath).toBe('trace-sigterm.json');
          await daemon!.getTraceManager().saveTrace(tempTracePath);
        });

        process.emit('SIGTERM' as NodeJS.Signals, 'SIGTERM');
        await new Promise((resolve) => setTimeout(resolve, 200));

        expect(daemon.isDaemonRunning()).toBe(false);
        expect(saveTraceSpy).toHaveBeenCalledWith('trace-sigterm.json');

        const content = await fs.readFile(tempTracePath, 'utf-8');
        const parsed = JSON.parse(content);
        expect(parsed.version).toBe('1.0');
        expect(parsed.entries).toContainEqual(entry);

        saveTraceSpy.mockRestore();
      } finally {
        delete process.env.NODE_ENV;
        await fs.rm(tempDir, { recursive: true, force: true });
      }
    });

    it('should still shut down gracefully when SIGTERM trace save fails', async () => {
      process.env.NODE_ENV = 'test';
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        daemon = new Daemon({ ipcPort: testPort });
        await daemon.start();

        vi.spyOn(daemon, 'saveTrace').mockRejectedValue(new Error('disk full'));

        process.emit('SIGTERM' as NodeJS.Signals, 'SIGTERM');
        await new Promise((resolve) => setTimeout(resolve, 200));

        expect(daemon.isDaemonRunning()).toBe(false);
        expect(consoleErrorSpy).toHaveBeenCalledWith('disk full');
      } finally {
        consoleErrorSpy.mockRestore();
        delete process.env.NODE_ENV;
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle IPC server start failure', async () => {
      // Create a daemon that will fail to start (port already in use)
      const config: DaemonConfig = {
        ipcPort: testPort,
      };

      daemon = new Daemon(config);
      await daemon.start();

      // Try to create another daemon with same port
      const conflictingDaemon = new Daemon({ ipcPort: testPort });

      await expect(conflictingDaemon.start()).rejects.toThrow();

      await conflictingDaemon.stop();
    });

    it('should handle config save failure', async () => {
      const config: DaemonConfig = {
        ipcPort: testPort,
        configPath: '/non-existent-directory/config.json',
      };

      daemon = new Daemon(config);

      // Should throw when loading config from non-existent directory
      await expect(daemon.loadConfig()).rejects.toThrow('Failed to load configuration');
    });
  });
});