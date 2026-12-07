/**
 * 生成一份最小的测试用 PDF（纯 ASCII），用于验证页面里的 PDF 解析链路。
 * node tests/make-pdf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(ROOT, 'tests', 'samples');
fs.mkdirSync(outDir, { recursive: true });

const lines = [
  'Physics Test Paper',
  '',
  '1. A car moves at 5 m/s for 10 s. How far does it travel?',
  'A. 20 m  B. 50 m  C. 60 m  D. 100 m',
  '',
  '2. True or false: sound travels faster in water than in air.',
  'A. True  B. False',
  '',
  '3. Write the unit of force.',
  '',
  '4. Explain why a heavy object falls as fast as a light one in vacuum.',
  '',
  'Answer Key',
  '1.B 2.A 3.N 4.'
];

function esc(s) { return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }

const content = [
  'BT',
  '/F1 13 Tf',
  '60 760 Td',
  '18 TL'
].concat(lines.map((l) => `(${esc(l)}) Tj T*`)).concat(['ET']).join('\n');

const objs = [];
objs.push('<< /Type /Catalog /Pages 2 0 R >>');
objs.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>');
objs.push(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`);
objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

let pdf = '%PDF-1.4\n';
const offsets = [];
objs.forEach((body, i) => {
  offsets.push(Buffer.byteLength(pdf, 'latin1'));
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
});
const xrefAt = Buffer.byteLength(pdf, 'latin1');
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
offsets.forEach((o) => { pdf += String(o).padStart(10, '0') + ' 00000 n \n'; });
pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

const file = path.join(outDir, 'sample-paper.pdf');
fs.writeFileSync(file, Buffer.from(pdf, 'latin1'));
console.log('已生成 ' + file + '（' + Buffer.byteLength(pdf, 'latin1') + ' 字节）');
