/**
 * 把 src/ 下的 CSS / JS 与 vendor/ 里的 pdf.js 内联成一个单文件 HTML。
 * 用法： node build.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');
const VENDOR = path.join(ROOT, 'vendor');
const OUT = path.join(ROOT, '刷题练习.html');

const read = (p) => fs.readFileSync(p, 'utf8');

const css = read(path.join(SRC, 'css', 'app.css'));

const jsDir = path.join(SRC, 'js');
const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();
if (!jsFiles.length) throw new Error('src/js 下没有找到脚本');
let js = jsFiles
  .map((f) => `/* ================= ${f} ================= */\n${read(path.join(jsDir, f))}`)
  .join('\n\n');

const pdfLib = read(path.join(VENDOR, 'pdf.min.js'));
const pdfWorker = read(path.join(VENDOR, 'pdf.worker.min.js'));
let vendor = pdfLib + '\n' + pdfWorker;

const guard = (code) => code.replace(/<\/script/gi, '<\\/script');

const html = read(path.join(SRC, 'index.html'))
  .replace('/*@CSS@*/', () => css)
  .replace('/*@VENDOR@*/', () => guard(vendor))
  .replace('/*@JS@*/', () => guard(js));

if (/\/\*@(CSS|VENDOR|JS)@\*\//.test(html)) throw new Error('还有占位符没有被替换');
if (/<\/script>/gi.test(html.replace(/<\/script>\s*<\/body>/i, ''))) {
  const lines = html.split('\n');
  const bad = lines.map((l, i) => [i + 1, l]).filter(([, l]) => /<\/script/i.test(l) && !/^\s*<\/script>\s*$/.test(l));
  if (bad.length) console.warn('⚠ 内联内容里出现了 </script：', bad.slice(0, 3));
}

fs.writeFileSync(OUT, html, 'utf8');

const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log('已生成 ' + OUT);
console.log('  脚本 ' + jsFiles.length + ' 个：' + jsFiles.join(', '));
console.log('  体积 ' + kb(Buffer.byteLength(html, 'utf8')));
