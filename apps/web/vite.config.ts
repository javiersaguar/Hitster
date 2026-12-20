import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const api = 'http://127.0.0.1:5174';
const proxy = {
  '/games': { target: api, changeOrigin: true },
  '/groups': { target: api, changeOrigin: true },
  '/catalog': { target: api, changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  // Puerto propio para poder levantar a la vez la API del otro worktree.
  server: { port: 5273, strictPort: true, proxy },
  preview: { port: 5274, strictPort: true, proxy },
  test: { include: ['src/**/*.test.ts'] },
});
