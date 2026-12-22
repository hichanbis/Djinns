import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { realpathSync } from 'node:fs';

export default defineConfig({
  plugins: [react()],
  base: './',
  // The reference art directory may be a junction into the local Drive mirror.
  server: { fs: { allow: ['.', realpathSync('references/concept-art')] } },
  build: {
    outDir: 'dist',
    sourcemap: true
  }
});
