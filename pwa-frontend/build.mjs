// Build mínimo para Vercel/Netlify: copia la PWA a dist/ y escribe dist/js/env.js
// con la variable de entorno VITE_API_URL (link HTTPS del backend).
// Sin dependencias: solo Node >= 18.
import { cpSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(dirname(fileURLToPath(import.meta.url))); // rutas relativas a pwa-frontend/

const ARCHIVOS = ['index.html', 'styles.css', 'sw.js', 'manifest.webmanifest', 'icons', 'js', 'data'];
const OUT = 'dist';

const apiUrl = (process.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
if (apiUrl && !apiUrl.startsWith('https://') && !apiUrl.startsWith('http://localhost')) {
  console.error(`VITE_API_URL debe ser https:// (llegó "${apiUrl}")`);
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const f of ARCHIVOS) cpSync(f, `${OUT}/${f}`, { recursive: true });
writeFileSync(
  `${OUT}/js/env.js`,
  `// Generado por build.mjs a partir de VITE_API_URL.\nexport const API_URL = ${JSON.stringify(apiUrl)};\n`
);

console.log(apiUrl ? `API: ${apiUrl}` : 'AVISO: VITE_API_URL vacía, la PWA llamará a /api en su mismo origen');
