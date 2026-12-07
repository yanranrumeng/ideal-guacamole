/**
 * 解析器单元测试： node tests/parser.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'src', 'js', '01-parser.js'), 'utf8');
const P = new Function(src + '\n;return {parseQuestions,qdNormalizeAnswer,qdStats,qdTitleFrom,qdCleanLines,qdExtractOptions};')();

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function group(name) { console.log('\n' + name); }

const choiceDoc = `数学练习卷
一、选择题
1. 下列函数中，定义域为 R 的是（  ）
A. y = 1/x
B. y = √x
C. y = x² + 1
D. y = ln x

2. 同时抛掷两枚均匀硬币，至少出现一个正面的概率是（  ）
A. 1/4  B. 1/2  C. 3/4  D. 1

二、判断题
3. 若 a > b，则 a² > b²。（  ）
A. 正确 B. 错误

4. 两条直线被第三条直线所截，同位角一定相等。（  ）

三、填空题
5. sin 30° 的值是 ______。

6. 等差数列 1, 4, 7, … 的第 10 项是 ______。

四、解答题
7. 解方程 x² − 4x + 3 = 0，并写出简要过程。

参考答案
1.C 2.C 3.B 4.错误 5.1/2 6.28
7. x₁ = 1，x₂ = 3`;

group('基础切分（题号 + 选项 + 答案）');
{
  const r = P.parseQuestions(choiceDoc);
  const qs = r.questions;
  ok('识别出 7 道题', qs.length === 7, qs.length);
  ok('第 1 题是选择题', qs[0].type === 'choice', qs[0].type);
  ok('第 1 题 4 个选项', qs[0].options.length === 4, qs[0].options.map(o => o.key));
  ok('第 1 题选项文本正确', qs[0].options[2].text.indexOf('x² + 1') >= 0, qs[0].options[2].text);
  ok('第 1 题答案 C', qs[0].answer === 'C', qs[0].answer);
  ok('第 2 题答案 C（同一行选项）', qs[1].answer === 'C', qs[1].answer);
  ok('第 3 题判断题', qs[2].type === 'judge', qs[2].type);
  ok('第 3 题答案为 错误', qs[2].answer === '错误', qs[2].answer);
  ok('第 4 题判断题（无选项）', qs[3].type === 'judge', qs[3].type);
  ok('第 5 题填空题', qs[4].type === 'fill', qs[4].type);
  ok('第 5 题答案 1/2', qs[4].answer === '1/2', qs[4].answer);
  ok('第 7 题主观题', qs[6].type === 'short', qs[6].type);
  ok('第 7 题答案含 x₁', qs[6].answer.indexOf('1') >= 0, qs[6].answer);
  ok('题干里没有残留「参考答案」', qs[6].stem.indexOf('参考答案') < 0, qs[6].stem);
  ok('统计缺答案 0', P.qdStats({ questions: qs }).missing === 0, P.qdStats({ questions: qs }));
}

group('答案区间写法 1-5 ABCDA');
{
  const doc = [
    '1. 下列说法正确的是（  ）', 'A. 甲的结论对', 'B. 乙的结论对', 'C. 丙的结论对', 'D. 都不对',
    '2. 下列说法正确的是（  ）', 'A. 甲', 'B. 乙', 'C. 丙', 'D. 丁',
    '3. 下列说法正确的是（  ）', 'A. 甲', 'B. 乙', 'C. 丙', 'D. 丁',
    '参考答案', '1-3 ABC'
  ].join('\n');
  const qs = P.parseQuestions(doc).questions;
  ok('3 道题', qs.length === 3, qs.length);
  ok('答案依次 A/B/C', qs.map(q => q.answer).join('') === 'ABC', qs.map(q => q.answer));
}

group('内联答案与解析');
{
  const doc = '1. 2 + 2 = ？（  ）\nA. 3\nB. 4\nC. 5\nD. 6\n【答案】B\n【解析】基础加法，2 + 2 = 4。';
  const qs = P.parseQuestions(doc).questions;
  ok('1 道题', qs.length === 1, qs.length);
  ok('答案 B', qs[0].answer === 'B', qs[0].answer);
  ok('解析被提取', /基础加法/.test(qs[0].explain), qs[0].explain);
  ok('题干不含【答案】', qs[0].stem.indexOf('【答案】') < 0, qs[0].stem);
}

group('第 N 题 写法 + 页码清理');
{
  const doc = ['第1题 计算 1 + 1 的值。', 'A. 1', 'B. 2', 'C. 3', 'D. 4',
    '—— 第 1 页 共 3 页 ——', '第2题 判断：0 是自然数。（  ）'].join('\n');
  const qs = P.parseQuestions(doc).questions;
  ok('2 道题', qs.length === 2, qs.length);
  ok('第 1 题有 4 个选项', qs[0].options.length === 4, qs[0].options.length);
  ok('页码行被清理', qs[0].stem.indexOf('共 3 页') < 0, qs[0].stem);
  ok('第 2 题是判断题', qs[1].type === 'judge', qs[1].type);
}

group('题干里的数字不误判为新题');
{
  const doc = ['1. 小明有 3 个苹果，吃了 1 个，又买了 2 个，现在有几个？', 'A. 3', 'B. 4', 'C. 5', 'D. 6',
    '2. 上题中 4 的平方是多少？', 'A. 8', 'B. 12', 'C. 16', 'D. 20'].join('\n');
  const qs = P.parseQuestions(doc).questions;
  ok('2 道题', qs.length === 2, qs.length);
}

group('答案归一化');
{
  const c = { type: 'choice', options: [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }] };
  const j = { type: 'judge', options: [] };
  ok('选择多答案排序', P.qdNormalizeAnswer(c, 'BA') === 'AB', P.qdNormalizeAnswer(c, 'BA'));
  ok('判断题 对 → 正确', P.qdNormalizeAnswer(j, '对') === '正确', P.qdNormalizeAnswer(j, '对'));
  ok('判断题 × → 错误', P.qdNormalizeAnswer(j, '×') === '错误', P.qdNormalizeAnswer(j, '×'));
  ok('全角字母', P.qdNormalizeAnswer(c, 'Ｂ') === 'B', P.qdNormalizeAnswer(c, 'Ｂ'));
}

group('乱码/空输入');
{
  ok('空字符串不抛错', P.parseQuestions('').questions.length === 0);
  ok('纯图片占位文本 → 0 题', P.parseQuestions('封面\n目录\n').questions.length === 0);
}

group('知识点推断');
{
  const doc = ['1. 求 sin 30° 的值（  ）', 'A. 1/2', 'B. √2/2', 'C. √3/2', 'D. 1', '参考答案', '1.A'].join('\n');
  const q = P.parseQuestions(doc).questions[0];
  ok('推断出三角相关知识点', /三角/.test(q.topic), q.topic);
}

console.log('\n通过 ' + pass + ' / ' + (pass + fail) + (fail ? '，失败 ' + fail : ''));
process.exit(fail ? 1 : 0);
