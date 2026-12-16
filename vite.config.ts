import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173, open: false },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
} as any);
