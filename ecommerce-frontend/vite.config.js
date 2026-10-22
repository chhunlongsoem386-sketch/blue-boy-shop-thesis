import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { initializeTheme } from './src/utils/theme.js'

export default defineConfig({
  plugins: [react(), {
    name: 'bbs-theme-initialization',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace('<!-- bbs-theme-init -->', `<script>(${initializeTheme.toString()})(window);</script>`);
      },
    },
  }],
  server: {
    host: true,
    allowedHosts: ['smallshop.teamkh.com', 'bbs.teamkh.com'],
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/storage': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
