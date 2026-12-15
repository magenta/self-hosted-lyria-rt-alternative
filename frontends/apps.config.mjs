/**
 * Shared Vite settings for the Lyria RealTime demo apps in this folder.
 *
 * Each app is built as-is from its AI Studio sources, with three adjustments so
 * it runs against the self-hosted Magenta RealTime 2 server instead of the
 * Gemini API:
 *   1. `@google/genai` resolves to AI Studio's `genaiProxy.ts` shim, which sends
 *      Lyria RealTime calls over a same-origin WebSocket (`/api/live-ws`).
 *   2. `process.env.*API_KEY` is replaced with a placeholder: no API key exists
 *      or is needed in the browser.
 *   3. Runtime CDN import maps are dropped (Vite bundles `lit`), and the shared
 *      app/model switcher (`/static/switcher.js`) is added to every page.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const APPS = ['promptdj', 'promptdj-midi', 'prompt-dj-kaoss', 'lyria-snake'];
export const OUT_ROOT = path.resolve(here, '../app/static/apps');

function mrt2Html() {
  return {
    name: 'mrt2-html',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/g, '');
      },
    },
  };
}

function switcherTag() {
  return {
    name: 'mrt2-switcher',
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [
          { tag: 'script', attrs: { src: '/static/switcher.js', defer: true }, injectTo: 'body' },
        ];
      },
    },
  };
}

/** Vite config for one app. `serverUrl` is the MRT2 server used by `npm run dev`. */
export function appConfig(app, { serverUrl = 'http://127.0.0.1:8080' } = {}) {
  if (!APPS.includes(app)) {
    throw new Error(`Unknown app "${app}". Expected one of: ${APPS.join(', ')}`);
  }
  return {
    root: path.join(here, app),
    base: `/apps/${app}/`,
    plugins: [mrt2Html(), switcherTag()],
    resolve: {
      alias: {
        '@google/genai': path.join(here, 'shared/genaiProxy.ts'),
      },
    },
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify('self-hosted'),
      'process.env.API_KEY': JSON.stringify('self-hosted'),
    },
    esbuild: {
      tsconfigRaw: {
        compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false },
      },
    },
    build: {
      target: 'es2022',
      outDir: path.join(OUT_ROOT, app),
      emptyOutDir: true,
      reportCompressedSize: false,
    },
    server: {
      proxy: {
        '/api': { target: serverUrl, ws: true, changeOrigin: true },
        '/ws': { target: serverUrl, ws: true, changeOrigin: true },
        '/static': { target: serverUrl, changeOrigin: true },
      },
    },
  };
}
