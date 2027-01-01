import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { PerformancePage } from './src/performance/PerformancePage';
import type { PerformanceReport } from './src/performance/report';
import type { CorpusManifest } from './src/search/types';
import { searchImplementationSha256 } from './scripts/search-fingerprint';

const firebaseConfig = JSON.parse(readFileSync(new URL('./firebase.json', import.meta.url), 'utf8'));
const securityHeaders = Object.fromEntries(firebaseConfig.hosting.headers[0].headers.map(
  ({ key, value }: { key: string; value: string }) => [key, value],
));
// Bundled WebView pages do not receive Firebase Hosting's response headers.
const bundledCsp = securityHeaders['Content-Security-Policy'].replace(/; frame-ancestors [^;]*/, '');
const homeEntry = fileURLToPath(new URL('./index.html', import.meta.url));
const performanceEntry = fileURLToPath(new URL('./search-performance/index.html', import.meta.url));
const reportPath = fileURLToPath(new URL('./public/data/search-performance.json', import.meta.url));
const manifestPath = fileURLToPath(new URL('./public/data/manifest.json', import.meta.url));
const benchmarkQuestions = 'virtual:benchmark-questions';
const corpusMetadata = 'virtual:corpus-metadata';

function readPerformanceReport(): PerformanceReport {
  return JSON.parse(readFileSync(reportPath, 'utf8'));
}

export default defineConfig(({ mode }) => ({
  plugins: [tailwindcss(), ...(mode === 'bus-audit' ? [{
    name: 'local-b41-audit-assets',
    generateBundle() {
      for (const file of ['b41-audit-v1.json', 'B41-PROVENANCE.json']) {
        const source = readFileSync(new URL(`./.cache/bus-performance/${file}`, import.meta.url));
        this.emitFile({ type: 'asset', fileName: `bus-performance/${file}`, source });
      }
    },
  } satisfies import('vite').Plugin] : []), {
    name: 'asknownyc-search-performance',
    configurePreviewServer(server) {
      // Match Hosting for content-addressed Vite bundles, including workers.
      server.middlewares.use((request, response, next) => {
        if (request.url?.startsWith('/assets/')) response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        next();
      });
    },
    resolveId(id) {
      if (id === benchmarkQuestions || id === corpusMetadata) return '\0' + id;
    },
    load(id) {
      if (id === '\0' + corpusMetadata) {
        this.addWatchFile(manifestPath);
        const { version, versionDate, sectionCount, passageCount, catalogCount, corpora }: CorpusManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        return 'export default ' + JSON.stringify({ version, versionDate, sectionCount, passageCount, catalogCount, corpora });
      }
      if (id !== '\0' + benchmarkQuestions) return;
      this.addWatchFile(reportPath);
      const questions = readPerformanceReport().questions
        .filter(row => row.scope === 'covered')
        .map(({ id, question }) => ({ id, question }));
      return 'export default ' + JSON.stringify(questions);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.filename !== performanceEntry) return html;
        const report = readPerformanceReport();
        const manifest: CorpusManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        if (report.indexVersion !== manifest.version || report.sectionTextSha256 !== manifest.sectionTextSha256 || report.askNowSearchSha256 !== searchImplementationSha256()) {
          throw new Error('The corpus or ranker has changed. Run npm run evaluate -- --write to refresh the performance report.');
        }
        return html.replace('<!--performance-report-->', () => renderToStaticMarkup(createElement(PerformancePage, { report, metadata: manifest })));
      },
    },
  }, ...(mode === 'ios' ? [{
    name: 'asknownyc-ios-html',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: bundledCsp }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
    ],
  } satisfies import('vite').Plugin] : [])],
  build: {
    ...(mode === 'bus-audit' ? { outDir: '.cache/bus-audit-dist', emptyOutDir: true } : {}),
    ...(mode === 'ios' ? { outDir: '.cache/ios-dist', emptyOutDir: true } : {}),
    rollupOptions: { input: { home: homeEntry, performance: performanceEntry } },
  },
  esbuild: { jsx: 'automatic' },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  preview: { headers: securityHeaders },
}));
