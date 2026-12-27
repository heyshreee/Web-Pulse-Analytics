import { deploymentGuard } from '../../scripts/frontend-environment.mjs'
import { trackerAsset } from './scripts/tracker-asset.mjs'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'

let marketingOrigin;
const backendTarget = process.env.BACKEND_URL || 'http://localhost:3000';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    deploymentGuard({ allowCustom: true }),
    trackerAsset(),
    react(),
    {
      name: 'marketing-origin',
      configResolved(config) {
        marketingOrigin = config.env.VITE_MARKETING_URL;
      },
      transformIndexHtml(html) {
        if (!marketingOrigin) return html;
        const url = new URL(marketingOrigin);
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid marketing origin');
        const origin = url.origin;
        return html.replaceAll('https://www.webpulseanalytics.tech/', origin + '/');
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5174,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
    proxy: {
      '^/platform-status[.]json$': {
        target: 'https://status.webpulseanalytics.tech',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', request => {
            request.removeHeader('cookie');
            request.removeHeader('authorization');
          });
        },
        rewrite: () => '/api/v1/platform/status',
      },
      '/api/v1': {
        target: backendTarget,
        changeOrigin: true,
        secure: false,
      },
      '/api/track': {
        target: backendTarget,
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
