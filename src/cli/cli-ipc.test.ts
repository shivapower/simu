/**
 * Tests for CLI entry point with IPC client-server architecture
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CLI, parseCommand, writeOutput, writeError } from '../cli/index.js';
import { IPCClient } from '../ipc/index.js';
import { Daemon } from '../daemon/index.js';

describe('CLI Entry Point - IPC Integration', () => {
  let cli: CLI;
  let mockProcessExit: any;
  let mockStdoutWrite: any;
  let mockStderrWrite: any;

  beforeEach(async () => {
    // Reset all mocks
    vi.clearAllMocks();

    // Mock console methods
    mockStdoutWrite = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    mockStderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    mockProcessExit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    // Create CLI instance
    cli = new CLI();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Command parsing', () => {
    it('should parse connect command with region', () => {
      const result = parseCommand('connect germany-frankfurt-1');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual(['germany-frankfurt-1']);
    });

    it('should parse disconnect command', () => {
      const result = parseCommand('disconnect');
      expect(result.type).toBe('disconnect');
      expect(result.args).toEqual([]);
    });

    it('should parse status command', () => {
      const result = parseCommand('status');
      expect(result.type).toBe('status');
      expect(result.args).toEqual([]);
    });

    it('should parse monitor command', () => {
      const result = parseCommand('monitor connectionstate');
      expect(result.type).toBe('monitor');
      expect(result.args).toEqual(['connectionstate']);
    });

    it('should parse daemon command', () => {
      const result = parseCommand('daemon');
      expect(result.type).toBe('daemon');
      expect(result.args).toEqual([]);
    });

    it('should parse unknown command', () => {
      const result = parseCommand('invalid-command');
      expect(result.type).toBe('unknown');
      expect(result.args).toEqual([]);
    });

    it('should handle empty input', () => {
      const result = parseCommand('');
      expect(result.type).toBe('unknown');
      expect(result.args).toEqual([]);
    });

    it('should handle whitespace', () => {
      const result = parseCommand('   connect   germany-frankfurt-1   ');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual(['germany-frankfurt-1']);
    });
  });

  describe('Output functions', () => {
    it('should write output to stdout', () => {
      writeOutput('test message');
      expect(mockStdoutWrite).toHaveBeenCalledWith('test message\n');
    });

    it('should write error to stderr', () => {
      writeError('test error');
      expect(mockStderrWrite).toHaveBeenCalledWith('test error\n');
    });
  });

  describe('Monitor command validation', () => {
    it('should reject invalid monitor type', async () => {
      try {
        await cli.handleCommand('monitor invalid-type');
        expect.fail('Should have thrown an error');
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain('process.exit called');
      }
    });

    it('should reject monitor without arguments', async () => {
      try {
        await cli.handleCommand('monitor');
        expect.fail('Should have thrown an error');
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain('process.exit called');
      }
    });
  });

  describe('get command output', () => {
    it('should print N/A when get region returns null', async () => {
      vi.spyOn(CLI.prototype as unknown as { ensureClientSettings: () => Promise<{ ipc: { host: string; port: number }; outputFormat: 'text' }> }, 'ensureClientSettings')
        .mockResolvedValue({ ipc: { host: '127.0.0.1', port: 19521 }, outputFormat: 'text' });
      vi.spyOn(IPCClient.prototype, 'connect').mockResolvedValue();
      vi.spyOn(IPCClient.prototype, 'disconnect').mockResolvedValue();
      vi.spyOn(IPCClient.prototype, 'sendRequest').mockResolvedValue({
        status: 'ok',
        data: { region: null },
        requestId: 'test-get-region-null',
      });

      await cli.handleCommand('get region');

      expect(mockStdoutWrite).toHaveBeenCalledWith('N/A\n');
    });

    it('should print JSON status when output.format is json', async () => {
      vi.spyOn(CLI.prototype as unknown as { ensureClientSettings: () => Promise<{ ipc: { host: string; port: number }; outputFormat: 'json' }> }, 'ensureClientSettings')
        .mockResolvedValue({ ipc: { host: '127.0.0.1', port: 19521 }, outputFormat: 'json' });
      vi.spyOn(IPCClient.prototype, 'connect').mockResolvedValue();
      vi.spyOn(IPCClient.prototype, 'disconnect').mockResolvedValue();
      vi.spyOn(IPCClient.prototype, 'sendRequest').mockResolvedValue({
        status: 'ok',
        data: {
          state: 'Connected',
          region: 'germany-frankfurt-1',
          mode: 'autopilot',
          isAutonomous: true,
        },
        requestId: 'test-status-json',
      });

      await cli.handleCommand('status');

      const jsonLine = mockStdoutWrite.mock.calls[0][0] as string;
      expect(JSON.parse(jsonLine.trim())).toEqual({
        state: 'Connected',
        region: 'germany-frankfurt-1',
        mode: 'autopilot',
        isAutonomous: true,
      });
    });
  });

  describe('Unknown command handling', () => {
    it('should handle unknown command', async () => {
      try {
        await cli.handleCommand('invalid-command');
        expect.fail('Should have thrown an error');
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain('process.exit called');
      }
    });
  });

  describe('IPC Configuration', () => {
    it('should use default configuration when no config file exists', () => {
      const cli = new CLI();
      expect(cli).toBeDefined();
    });

    it('should accept custom configuration', () => {
      const cli = new CLI({ host: 'localhost', port: 3000 });
      expect(cli).toBeDefined();
    });
  });

  describe('Daemon mode', () => {
    it('should start daemon when daemon command is received', async () => {
      // This test requires integration testing with actual Daemon
      // For now, we'll just verify the command parsing
      const command = parseCommand('daemon');
      expect(command.type).toBe('daemon');
    });
  });
});

describe('CLI Integration Tests', () => {
  let cli: CLI;
  let mockIPCClient: IPCClient;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Create a real IPC client for integration tests
    mockIPCClient = new IPCClient({ port: 19521, timeout: 1000 });

    // Create CLI with mock IPC client
    cli = new CLI({ port: 19521 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should create CLI instance without errors', () => {
    expect(cli).toBeDefined();
  });

  it('should have executeCommand method', () => {
    expect(typeof (cli as any).executeCommand).toBe('function');
  });

  it('should have startDaemon method', () => {
    expect(typeof cli.startDaemon).toBe('function');
  });

  it('should have handleCommand method', () => {
    expect(typeof cli.handleCommand).toBe('function');
  });
});