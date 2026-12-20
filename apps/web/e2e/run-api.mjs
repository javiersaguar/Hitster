import { spawn } from 'node:child_process';

const child = spawn('npx', ['playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, HITSTER_E2E: 'api' },
  shell: true,
});
child.on('exit', (code) => process.exit(code ?? 1));
