import fs from 'node:fs';
const ROOT = 'D:/DSH工作区/刷题练习/src/js/';
for (const f of ['04-import.js', '05-editor.js', '06-setup.js', '07-practice.js', '08-result.js']) {
  const s = fs.readFileSync(ROOT + f, 'utf8');
  const acts = [...new Set([...s.matchAll(/data-act=\\?['"]([a-z0-9-]+)/g)].map((m) => m[1]))];
  const attrs = [...new Set([...s.matchAll(/data-([a-z-]+)=/g)].map((m) => m[1]))];
  console.log('\n' + f);
  console.log('  acts: ' + acts.join(', '));
  console.log('  data-attrs: ' + attrs.join(', '));
}
