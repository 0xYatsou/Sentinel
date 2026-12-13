import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Politique de sécurité du contenu, injectée uniquement dans le build :
 * en développement, le rechargement à chaud de React a besoin d'un script en ligne.
 * Les seules origines externes autorisées sont les API publiques de marché.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://api.hyperliquid.xyz wss://api.hyperliquid.xyz https://fapi.binance.com wss://fstream.binance.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function cspOnBuild(): Plugin {
  return {
    name: 'sentinel-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

// Le Worker local écoute sur 127.0.0.1:8787 ; l'interface lui relaie /api.
export default defineConfig({
  plugins: [react(), tailwindcss(), cspOnBuild()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
