import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // PGlite trae su propio WebAssembly: Vite no debe preempaquetarlo.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
});
