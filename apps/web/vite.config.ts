import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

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
  "connect-src 'self' https://api.hyperliquid.xyz wss://api.hyperliquid.xyz https://fapi.binance.com wss://fstream.binance.com https://api.binance.com wss://stream.binance.com:9443 https://api.bybit.com wss://stream.bybit.com https://www.okx.com https://api.gateio.ws https://www.coinboss.com wss://ws.okx.com https://api.bitget.com wss://ws.bitget.com",
  // Graphique TradingView, affiché à la demande.
  'frame-src https://www.tradingview-widget.com',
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
        injectTo: 'head',
      },
    ],
  };
}

// Le Worker local écoute sur 127.0.0.1:8787 ; l'interface lui relaie /api.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cspOnBuild(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'topo.svg'],
      manifest: {
        name: 'SENTINEL | Market Intelligence Terminal',
        short_name: 'SENTINEL',
        description: 'Surveillance personnelle des marchés : sessions, crypto, macro, alertes.',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0B1618',
        theme_color: '#0B1618',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Seule l'interface est mise en cache : les données de marché ne le sont jamais,
        // pour ne pas afficher d'anciens prix comme s'ils étaient actuels.
        importScripts: ['notifications-sw.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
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
