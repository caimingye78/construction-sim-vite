import { defineConfig } from 'vite';

export default defineConfig({
  base: '/construction-sim-vite/',
  build: { chunkSizeWarningLimit: 4500 },
});
