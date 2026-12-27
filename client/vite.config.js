import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api/orders/stream': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        timeout: 0,
        proxyTimeout: 0,
      },
      '/api/genie/chat': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        timeout: 0,
        proxyTimeout: 0,
      },
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});

