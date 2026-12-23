// Assemble le jeu en une page autonome : index.html (script, styles et modèles 3D inclus).
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
const dev = process.argv.includes('--dev');
const r = await build({
  entryPoints: ['src/main.js'], bundle: true, write: false, outdir: 'out', format: 'iife', target: 'es2022',
  minify: !dev, legalComments: 'none', loader: { '.gz': 'binary' }, logLevel: 'warning',
});
const js = r.outputFiles.find((f) => f.path.endsWith('.js')).text, css = r.outputFiles.find((f) => f.path.endsWith('.css')).text;
const html = (await readFile('src/index.html', 'utf8'))
  .replace('<!--STYLE-->', () => `<style>${css}</style>`)
  .replace('<!--SCRIPT-->', () => `<script>${js.replace(/<\/script/g, '<\\/script')}</script>`);
await writeFile('index.html', html);
console.log(`index.html : ${(html.length / 1048576).toFixed(2)} Mo`);
