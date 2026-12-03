const { spawn } = require('child_process');

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const backendScript = mode === 'start' ? 'backend:start' : 'backend:dev';
const frontendScript = 'frontend:dev';

const children = [backendScript, frontendScript].map((script) =>
  spawn(npmCmd, ['run', script], { stdio: 'inherit', shell: isWin })
);

const shutdown = (signal) => {
  for (const child of children) {
    if (!child.killed) {
      child.kill(signal);
    }
  }
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

children.forEach((child) => {
  child.on('exit', (code) => {
    if (code && code !== 0) {
      shutdown('SIGTERM');
    }
  });
});
