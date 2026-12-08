import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// '/t' and '/r' must only match the tracking routes; a bare prefix would also
// swallow SPA pages like /templates and /register on refresh.
// xfwd passes the visitor's IP to the API (used to rate-limit public forms).
const api = { target: 'http://localhost:3001', xfwd: true };
const apiProxy = {
  '/api': api,
  '^/t/': api,
  '^/r/': api,
  // Click-to-WhatsApp short links and the embeddable chat widget
  '^/w/': api,
  '/webhooks': api,
  '/media': api,
  // Live call audio (telephony provider WebSocket) is served by the voice gateway process.
  '/voice': { target: 'http://localhost:3002', ws: true, changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: {
    port: 5173,
    host: '0.0.0.0',
    allowedHosts: ['rabbitgrowth.si', 'www.rabbitgrowth.si', 'marketing.bitefordeals.com'],
    proxy: apiProxy,
  },
});
