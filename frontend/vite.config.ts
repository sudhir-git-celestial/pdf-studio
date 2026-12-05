import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const apiTarget = process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'PDF Studio',
        short_name: 'PDF Studio',
        description: 'General-purpose browser-based PDF editor for resumes, forms, invoices, and notes.',
        start_url: '/',
        scope: '/',
        theme_color: '#1e40af',
        background_color: '#0f172a',
        display: 'standalone',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [
          /^\/upload/,
          /^\/edit/,
          /^\/download/,
          /^\/files/,
          /^\/ocr/,
          /^\/convert/,
          /^\/compare/,
          /^\/health/,
        ],
        runtimeCaching: [
          {
            urlPattern: /^\/(upload|edit|download|files|ocr|convert|compare|health)/,
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand', '@tanstack/react-query'],
          'vendor-mui': ['@mui/material', '@mui/icons-material', '@emotion/react', '@emotion/styled'],
          'vendor-pdfjs': ['pdfjs-dist'],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/upload': apiTarget,
      '/edit': apiTarget,
      '/download': apiTarget,
      '/files': apiTarget,
      '/health': apiTarget,
      '/ocr': apiTarget,
      '/convert': apiTarget,
      '/compare': apiTarget,
    },
  },
});
