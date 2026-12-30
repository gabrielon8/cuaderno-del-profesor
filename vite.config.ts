import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Guarda la app en el dispositivo para que abra sin internet.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // se registra a mano en main.tsx (y sin fallar donde no se permite)
      manifest: false, // se usa public/manifest.webmanifest
      workbox: { globPatterns: ['**/*.{js,mjs,css,html,webmanifest}'], maximumFileSizeToCacheInBytes: 3 * 1024 * 1024 },
    }),
  ],
  base: './',
  // Fecha de la versión, para saber en cada dispositivo cuál se está usando (💾 Copias y datos).
  define: { __BUILD__: JSON.stringify(new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' })) },
  test: { environment: 'node' },
} as any);
