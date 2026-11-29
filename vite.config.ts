import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // applied by src/pwa.ts, never during a session
      // Registered in src/main.tsx so the installed app checks for new versions while it stays open.
      injectRegister: null,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        id: '/',
        name: 'SAT Practice',
        short_name: 'SAT',
        start_url: '/',
        scope: '/',
        categories: ['education'],
        // Re-use the open app window instead of opening a second one (Chrome/Edge desktop).
        launch_handler: { client_mode: 'focus-existing' },
        description: "Leyla's 15-minute SAT practice",
        theme_color: '#3b5bdb',
        background_color: '#ffffff',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
