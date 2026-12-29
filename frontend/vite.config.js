import { readFileSync } from 'node:fs';
const readerFiles = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'spa.traineddata.gz': '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
};
const reader = {
  name: 'local-receipt-reader',
  configureServer(server) {
    server.middlewares.use('/lector', (req, res, next) => {
      const name = req.url.slice(1);
      if (!Object.hasOwn(readerFiles, name)) return next();
      res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
      res.end(readFileSync('node_modules/' + readerFiles[name]));
    });
  },
  generateBundle() {
    for (const [name, file] of Object.entries(readerFiles))
      this.emitFile({
        type: 'asset',
        fileName: 'lector/' + name,
        source: readFileSync('node_modules/' + file),
      });
  },
};
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), reader],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  preview: { host: '127.0.0.1' },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          utils: ['axios', 'date-fns'],
        },
      },
    },
  },
});
