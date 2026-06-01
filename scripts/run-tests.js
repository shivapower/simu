#!/usr/bin/env node
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const vitestPath = join(__dirname, '../node_modules/vitest/dist/cli.js');

console.log('Starting parallel test execution (3 threads)...');
console.log('='.repeat(50));

const startTime = Date.now();

const vitest = spawn('node', [
  vitestPath,
  'run',
  '--pool', 'forks',
  '--maxWorkers', '3',
  '--no-coverage',
  '--reporter', 'verbose',
  '--testTimeout', '300000'
], {
  cwd: join(__dirname, '..')
});

vitest.stdout.on('data', (data) => {
  process.stdout.write(data);
});

vitest.stderr.on('data', (data) => {
  process.stderr.write(data);
});

vitest.on('close', (code) => {
  const endTime = Date.now();
  const duration = ((endTime - startTime) / 1000).toFixed(2);

  console.log('');
  console.log('='.repeat(50));
  console.log(`Test execution completed in ${duration}s`);
  console.log(`Exit code: ${code}`);

  if (code === 0) {
    console.log('✅ All tests passed');
  } else {
    console.log('❌ Some tests failed');
  }
});
