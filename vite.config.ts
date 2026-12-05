import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  // El sitio se publica en https://mgbriones.github.io/miru/
  base: '/miru/',
  plugins: [react()],
  // PGlite trae su propio WebAssembly: Vite no debe preempaquetarlo.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
});
