import { defineConfig } from 'vite';

export default defineConfig({
  base: '/construction-sim/',
  build: { chunkSizeWarningLimit: 4500 },
});
