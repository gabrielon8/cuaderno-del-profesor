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
      workbox: { globPatterns: ['**/*.{js,css,html,webmanifest}'], maximumFileSizeToCacheInBytes: 3 * 1024 * 1024 },
    }),
  ],
  base: './',
  test: { environment: 'node' },
} as any);
