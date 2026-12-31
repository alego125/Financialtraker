// Package the same interactive demo as a single offline file. No API or login.
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const entry = 'fintrack-demo.jsx';
const result = await build({
  configFile: false,
  plugins: [react(), {
    name: 'portable-demo',
    resolveId(id) { if (id === entry) return entry; },
    load(id) {
      if (id === entry) return `
        import { createRoot } from 'react-dom/client';
        import DemoPage from '/src/pages/DemoPage';
        import '/src/components/layout/banking-layout.css';
        import '/src/index.css';
        import '/src/fintrack-refresh.css';

        createRoot(document.getElementById('root')).render(<DemoPage portable />);
      `;
    },
  }],
  build: {
    write: false,
    rollupOptions: { input: entry, output: { inlineDynamicImports: true } },
  },
});

const encode = async (file, type) => {
  const bytes = await readFile('public/' + file);
  return 'data:' + type + ';base64,' + bytes.toString('base64');
};
const logo = await encode('pulso.svg', 'image/svg+xml');
const script = result.output.find(file => file.type === 'chunk').code
  .replaceAll('/pulso.svg', logo).replace(/<\/script/gi, '<\\/script');
const styles = result.output.filter(file => file.fileName.endsWith('.css')).map(file => file.source).join('\n')
  .replaceAll('/fuji.webp', await encode('fuji.webp', 'image/webp'))
  .replaceAll('/inter.woff2', await encode('inter.woff2', 'font/woff2'));
const license = await readFile('public/Inter-LICENSE.txt', 'utf8');

await mkdir('offline', { recursive: true });
await writeFile('offline/FinTrack-demo.html', `<!doctype html>
<html lang="es-AR"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'">
<title>FinTrack · Demo local</title>
<link rel="icon" href="${logo}"><style>${styles}</style>
</head><body><div id="root"></div>
<script>${script}</script>
<!-- ${license} -->
</body></html>`);
