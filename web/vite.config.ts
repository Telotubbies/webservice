// Vite config — dev/preview run on :5199 and proxy /api + /ws to the backend
// (or the in-process mock under MOCK_API=1) plus the same-origin wds Keycloak
// realm. The build keeps font files external because CSP allows 'self' only.

import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { mockApi } from './mock/devApi.ts';

// Backend per contract: FastAPI serves REST under /api, WS at /ws.
// Host port follows BACKEND_PORT (compose default 8000; this box maps 8001).
declare const process: { env: Record<string, string | undefined> };
const API_TARGET = `http://localhost:${process.env.BACKEND_PORT || '8000'}`;

// MOCK_API=1 serves /api from web/mock/devApi.ts instead of the backend.
const MOCK = process.env.MOCK_API === '1';

const proxy = {
  ...(MOCK ? {} : {
    '/api': { target: API_TARGET, changeOrigin: true },
    '/ws': { target: API_TARGET, ws: true, changeOrigin: true },
  }),
  // same-origin Keycloak — wds realm + login assets only
  '/realms/wds': { target: 'http://localhost:8080', changeOrigin: true },
  '/resources': { target: 'http://localhost:8080', changeOrigin: true },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), ...(MOCK ? [mockApi()] : [])],
  build: {
    // never inline fonts — CSP allows fonts from 'self' only
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/examples/')) return 'vendor-three-addons';
          if (id.includes('node_modules/three/')) return 'vendor-three';
          if (id.includes('node_modules/uplot/')) return 'vendor-uplot';
          if (id.includes('node_modules/motion/') || id.includes('node_modules/framer-motion/')) return 'vendor-motion';
          if (id.includes('node_modules/@tanstack/react-query/')) return 'vendor-query';
          if (id.includes('node_modules/oidc-client-ts/')) return 'vendor-oidc';
          if (id.includes('node_modules/i18next') || id.includes('node_modules/react-i18next')) return 'vendor-i18n';
          if (id.includes('node_modules/react-markdown/') || id.includes('node_modules/remark-') || id.includes('node_modules/mdast-') || id.includes('node_modules/micromark')) return 'vendor-markdown';
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/react-router')) return 'vendor-react';
          if (id.includes('node_modules/lucide-react/')) return 'vendor-icons';
        },
      },
    },
  },
  server: { port: 5199, strictPort: true, proxy },
  preview: { port: 5199, proxy },
});
