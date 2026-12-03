import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');

const MAX_INDEX_HTML_BYTES = 25_600;
const MAX_MAIN_JS_GZIP_BYTES = 122_880;
const MAX_PORTAL_JS_GZIP_BYTES = 90_000;

function fail(msg) {
  console.error(`[BUDGET FAIL] ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(distDir)) {
  fail(`Diretório dist/ ausente em ${distDir}. Execute 'npm run build' antes.`);
}

const indexPath = path.join(distDir, 'index.html');
if (!fs.existsSync(indexPath)) {
  fail('dist/index.html não encontrado.');
}
const indexBytes = fs.statSync(indexPath).size;
const indexHtml = fs.readFileSync(indexPath, 'utf8');
if (indexBytes > MAX_INDEX_HTML_BYTES) {
  fail(`dist/index.html (${indexBytes} B) excedeu limite de ${MAX_INDEX_HTML_BYTES} B.`);
}
if (indexHtml.includes('vendor-ui5')) {
  fail('dist/index.html não deve pré-carregar ou referenciar vendor-ui5 no entry shell.');
}

const assetsDir = path.join(distDir, 'assets');
if (!fs.existsSync(assetsDir)) {
  fail('dist/assets/ não encontrado.');
}
const mainEntries = fs.readdirSync(assetsDir).filter((f) => /^main-.*\.js$/.test(f));
if (mainEntries.length === 0) {
  fail('Bundle principal main-*.js não encontrado em dist/assets/.');
}
const mainPath = path.join(assetsDir, mainEntries[0]);
const mainBuf = fs.readFileSync(mainPath);
const mainSource = mainBuf.toString('utf8');
if (/import[^;\n]*from\s*["']\.\/vendor-ui5-/.test(mainSource)) {
  fail(`${mainEntries[0]} não deve importar estaticamente ./vendor-ui5-*.`);
}
for (const leakedToken of ['portal-transporte', 'transporte-publico', 'viewInscricao']) {
  if (mainSource.includes(leakedToken)) {
    fail(`${mainEntries[0]} não deve conter código do Portal /transporte/ (${leakedToken}).`);
  }
}
const mainGzipBytes = zlib.gzipSync(mainBuf).length;
if (mainGzipBytes > MAX_MAIN_JS_GZIP_BYTES) {
  fail(`${mainEntries[0]} gzip (${mainGzipBytes} B) excedeu limite de ${MAX_MAIN_JS_GZIP_BYTES} B.`);
}

const legacyJsonPath = path.join(distDir, 'data', 'servidores_consolidados.json');
if (fs.existsSync(legacyJsonPath)) {
  fail('Arquivo proibido dist/data/servidores_consolidados.json presente no artefato de build.');
}

const swPath = path.join(distDir, 'sw.js');
if (!fs.existsSync(swPath)) {
  fail('dist/sw.js não encontrado.');
}
const swContent = fs.readFileSync(swPath, 'utf8');
if (!/olympos-shell-v(?:6|7)\.\d+\.\d+-[a-z0-9]+/.test(swContent)) {
  fail('dist/sw.js não contém identificador versionado esperado (olympos-shell-v6/7.x.x-<hash>).');
}
if (!swContent.includes('transporte') || !swContent.includes("olympos-shell-")) {
  fail('dist/sw.js deve isolar /transporte/ e restringir cleanup ao prefixo olympos-shell-.');
}

// Dual-PWA Portal /transporte/
const portalIndexPath = path.join(distDir, 'transporte', 'index.html');
if (!fs.existsSync(portalIndexPath)) {
  fail('dist/transporte/index.html não encontrado.');
}
const portalIndexBytes = fs.statSync(portalIndexPath).size;
if (portalIndexBytes > MAX_INDEX_HTML_BYTES) {
  fail(`dist/transporte/index.html (${portalIndexBytes} B) excedeu limite de ${MAX_INDEX_HTML_BYTES} B.`);
}

const portalManifestPath = path.join(distDir, 'transporte', 'manifest.json');
if (!fs.existsSync(portalManifestPath)) {
  fail('dist/transporte/manifest.json não encontrado.');
}
const portalSwPath = path.join(distDir, 'transporte', 'sw.js');
if (!fs.existsSync(portalSwPath)) {
  fail('dist/transporte/sw.js não encontrado.');
}
const portalSwContent = fs.readFileSync(portalSwPath, 'utf8');
if (!/olympos-transporte-v(?:6|7)\.\d+\.\d+-[a-z0-9]+/.test(portalSwContent)) {
  fail('dist/transporte/sw.js não contém identificador versionado esperado (olympos-transporte-v6/7.x.x-<hash>).');
}

const portalEntries = fs.readdirSync(assetsDir).filter((f) => /^transportePortal-.*\.js$/.test(f));
if (portalEntries.length === 0) {
  fail('Bundle transportePortal-*.js não encontrado em dist/assets/.');
}
const portalBuf = fs.readFileSync(path.join(assetsDir, portalEntries[0]));
const portalGzipBytes = zlib.gzipSync(portalBuf).length;
if (portalGzipBytes > MAX_PORTAL_JS_GZIP_BYTES) {
  fail(`${portalEntries[0]} gzip (${portalGzipBytes} B) excedeu limite de ${MAX_PORTAL_JS_GZIP_BYTES} B.`);
}

console.log(
  `[BUDGET OK] index.html=${indexBytes} B (<= ${MAX_INDEX_HTML_BYTES} B) | ` +
    `${mainEntries[0]} gzip=${mainGzipBytes} B (<= ${MAX_MAIN_JS_GZIP_BYTES} B) | ` +
    `transporte/index.html=${portalIndexBytes} B | ${portalEntries[0]} gzip=${portalGzipBytes} B (<= ${MAX_PORTAL_JS_GZIP_BYTES} B) | ` +
    `sw.js=v7.0.0`,
);
