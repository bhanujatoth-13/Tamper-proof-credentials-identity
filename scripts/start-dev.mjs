import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const lockFile = path.resolve(process.cwd(), '.next', 'dev', 'lock');
if (fs.existsSync(lockFile)) {
  try {
    fs.unlinkSync(lockFile);
  } catch {
    // Ignore if already removed
  }
}

// Parse optional --port / -p flags (safely ignoring Vite-specific flags like --host)
let port = process.env.PORT || '3000';
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg.startsWith('--port=')) {
    port = arg.slice(7);
  } else if ((arg === '-p' || arg === '--port') && args[i + 1]) {
    port = args[i + 1];
    i++;
  }
}

const nextBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'next');
const child = spawn(nextBin, ['dev', '-p', port, '-H', '0.0.0.0'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: '1',
  },
});

const shutdown = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
