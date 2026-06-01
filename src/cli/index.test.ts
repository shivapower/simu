import { describe, it, expect } from 'vitest';
import {
  parseCommand,
  ParsedCommand,
  normalizeOutputFormat,
  formatStatusOutput,
  formatGetOutput,
  formatCommandResultOutput,
  formatMonitorEventOutput,
} from './index.js';

describe('CLI Command Parser', () => {
  describe('parseCommand', () => {
    it('should parse connect command without region', () => {
      const result = parseCommand('connect');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('connect');
    });

    it('should parse connect command with region', () => {
      const result = parseCommand('connect germany-frankfurt-1');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual(['germany-frankfurt-1']);
      expect(result.raw).toBe('connect germany-frankfurt-1');
    });

    it('should parse disconnect command', () => {
      const result = parseCommand('disconnect');
      expect(result.type).toBe('disconnect');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('disconnect');
    });

    it('should parse status command', () => {
      const result = parseCommand('status');
      expect(result.type).toBe('status');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('status');
    });

    it('should parse monitor command with type', () => {
      const result = parseCommand('monitor connectionstate');
      expect(result.type).toBe('monitor');
      expect(result.args).toEqual(['connectionstate']);
      expect(result.raw).toBe('monitor connectionstate');
    });

    it('should parse save-trace command with filepath', () => {
      const result = parseCommand('save-trace /path/to/trace.json');
      expect(result.type).toBe('save-trace');
      expect(result.args).toEqual(['/path/to/trace.json']);
      expect(result.raw).toBe('save-trace /path/to/trace.json');
    });

    it('should parse load-trace command with filepath', () => {
      const result = parseCommand('load-trace /path/to/trace.json');
      expect(result.type).toBe('load-trace');
      expect(result.args).toEqual(['/path/to/trace.json']);
      expect(result.raw).toBe('load-trace /path/to/trace.json');
    });

    it('should handle unknown commands', () => {
      const result = parseCommand('connct');
      expect(result.type).toBe('unknown');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('connct');
    });

    it('should handle empty input', () => {
      const result = parseCommand('');
      expect(result.type).toBe('unknown');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('');
    });

    it('should handle whitespace-only input', () => {
      const result = parseCommand('   ');
      expect(result.type).toBe('unknown');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('   ');
    });

    it('should trim leading and trailing whitespace', () => {
      const result = parseCommand('  connect  germany-frankfurt-1  ');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual(['germany-frankfurt-1']);
    });

    it('should handle multiple spaces between arguments', () => {
      const result = parseCommand('connect    germany-frankfurt-1');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual(['germany-frankfurt-1']);
    });

    it('should be case-insensitive for command names', () => {
      const result1 = parseCommand('CONNECT');
      expect(result1.type).toBe('connect');

      const result2 = parseCommand('Connect');
      expect(result2.type).toBe('connect');

      const result3 = parseCommand('CoNnEcT');
      expect(result3.type).toBe('connect');
    });

    it('should preserve case for arguments', () => {
      const result = parseCommand('connect Germany-Frankfurt-1');
      expect(result.args).toEqual(['Germany-Frankfurt-1']);
    });

    it('should handle commands with multiple arguments', () => {
      const result = parseCommand('connect arg1 arg2 arg3');
      expect(result.type).toBe('connect');
      expect(result.args).toEqual(['arg1', 'arg2', 'arg3']);
    });

    it('should handle typos as unknown commands', () => {
      const typos = ['connct', 'disconnet', 'staus', 'moniter'];
      
      typos.forEach(typo => {
        const result = parseCommand(typo);
        expect(result.type).toBe('unknown');
      });
    });

    it('should parse save-trace without filepath', () => {
      const result = parseCommand('save-trace');
      expect(result.type).toBe('save-trace');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('save-trace');
    });

    it('should parse load-trace without filepath', () => {
      const result = parseCommand('load-trace');
      expect(result.type).toBe('load-trace');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('load-trace');
    });

    it('should parse save-trace with relative path', () => {
      const result = parseCommand('save-trace ./trace.json');
      expect(result.type).toBe('save-trace');
      expect(result.args).toEqual(['./trace.json']);
      expect(result.raw).toBe('save-trace ./trace.json');
    });

    it('should be case-insensitive for save-trace', () => {
      const result1 = parseCommand('SAVE-TRACE');
      expect(result1.type).toBe('save-trace');

      const result2 = parseCommand('Save-Trace');
      expect(result2.type).toBe('save-trace');
    });

    it('should be case-insensitive for load-trace', () => {
      const result1 = parseCommand('LOAD-TRACE');
      expect(result1.type).toBe('load-trace');

      const result2 = parseCommand('Load-Trace');
      expect(result2.type).toBe('load-trace');
    });

    it('should parse get command with connectionstate', () => {
      const result = parseCommand('get connectionstate');
      expect(result.type).toBe('get');
      expect(result.args).toEqual(['connectionstate']);
      expect(result.raw).toBe('get connectionstate');
    });

    it('should parse get command without arguments', () => {
      const result = parseCommand('get');
      expect(result.type).toBe('get');
      expect(result.args).toEqual([]);
      expect(result.raw).toBe('get');
    });

    it('should be case-insensitive for get command', () => {
      const result1 = parseCommand('GET');
      expect(result1.type).toBe('get');

      const result2 = parseCommand('Get');
      expect(result2.type).toBe('get');

      const result3 = parseCommand('GET CONNECTIONSTATE');
      expect(result3.type).toBe('get');
      expect(result3.args).toEqual(['CONNECTIONSTATE']);
    });

    it('should parse get command with region argument', () => {
      const result = parseCommand('get region');
      expect(result.type).toBe('get');
      expect(result.args).toEqual(['region']);
      expect(result.raw).toBe('get region');
    });

    it('should parse get command with multiple arguments', () => {
      const result = parseCommand('get connectionstate region');
      expect(result.type).toBe('get');
      expect(result.args).toEqual(['connectionstate', 'region']);
      expect(result.raw).toBe('get connectionstate region');
    });

    it('should trim whitespace around get command', () => {
      const result = parseCommand('  get connectionstate  ');
      expect(result.type).toBe('get');
      expect(result.args).toEqual(['connectionstate']);
    });
  });
});

describe('CLI output format', () => {
  const statusData = {
    state: 'Disconnected',
    region: null,
    mode: 'autopilot',
    isAutonomous: false,
  };

  it('should normalize output format', () => {
    expect(normalizeOutputFormat('json')).toBe('json');
    expect(normalizeOutputFormat('text')).toBe('text');
    expect(normalizeOutputFormat('human')).toBe('text');
    expect(normalizeOutputFormat(undefined)).toBe('text');
  });

  it('should format status as text lines', () => {
    expect(formatStatusOutput('text', statusData)).toEqual([
      'State: Disconnected',
      'Location: N/A',
      'Mode: autopilot',
      'Autonomous: No',
    ]);
  });

  it('should format status as JSON', () => {
    const lines = formatStatusOutput('json', statusData);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toEqual(statusData);
  });

  it('should format get region for text and json', () => {
    expect(formatGetOutput('text', 'region', { region: null })).toBe('N/A');
    expect(JSON.parse(formatGetOutput('json', 'region', { region: null }))).toEqual({ region: null });
  });

  it('should format command results', () => {
    const response = { status: 'ok', message: 'Disconnected' };
    expect(formatCommandResultOutput('text', response)).toBe('Disconnected');
    expect(JSON.parse(formatCommandResultOutput('json', response))).toEqual({
      status: 'ok',
      message: 'Disconnected',
      data: undefined,
    });
  });

  it('should format monitor events', () => {
    const event = {
      state: 'Connected',
      timestamp: '2024-01-01T00:00:00.000Z',
      region: 'usa-new-york-1',
    };
    expect(formatMonitorEventOutput('text', event)).toBe(
      '2024-01-01T00:00:00.000Z Connected usa-new-york-1'
    );
    expect(JSON.parse(formatMonitorEventOutput('json', event))).toEqual(event);
  });
});
