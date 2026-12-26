import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { splitFiles, filesOf, nameProblem, readableOutput } from '../src/engine/files.js';
import { findOutput } from '../src/engine/court-block.js';
import { deliver, copyAll, pdfPage } from '../src/app/delivery.js';

const root = mkdtempSync(path.join(os.tmpdir(), 'debate files ção '));
test.after(() => rmSync(root, { recursive: true, force: true }));
const file = (name, content) => `<file name="${name}">\n${content}\n</file>`;

test('an output is split into text and complete files', () => {
  const { parts, error } = splitFiles(`Intro\n\n${file('src/app.js', 'a();\n\nb();')}\n\nBetween\n${file('ação.md', '# Olá')}`);
  assert.equal(error, null);
  assert.deepEqual(parts, [{ text: 'Intro' }, { name: 'src/app.js', content: 'a();\n\nb();\n' }, { text: 'Between' }, { name: 'ação.md', content: '# Olá\n' }]);
  assert.deepEqual(filesOf('Just text about a `<file>` tag.'), []);
});

test('a page with its own <output> or </file> does not cut the result', () => {
  const page = '<form>\n<output>\n0\n</output>\n</file>\n</form>';
  const { output, error } = findOutput(`Done.\n\n<output>\nHere.\n\n${file('a.html', page)}\n</output>`);
  assert.equal(error, null);
  assert.equal(filesOf(output)[0].content, `${page}\n`);
  assert.ok(output.startsWith('Here.'));
});

test('names that leave the folder, break Windows or are not text are refused', () => {
  for (const bad of ['', '../x.txt', 'a/../../x', '/x', 'C:/x', 'a\\b', 'a//b', 'x.', 'x ', 'CON', 'nul.txt', 'a/COM1.log', 'x:y', 'a\u202etxt.js', 'r.docx', 'r.PNG', 'x.lnk', 'a/desktop.ini', 'x.url', 'a'.repeat(121)]) {
    assert.ok(nameProblem(bad), JSON.stringify(bad));
  }
  for (const good of ['index.html', 'src/a b.py', '.gitignore', 'Dockerfile', 'preços.csv', 'resumo.pdf']) assert.equal(nameProblem(good), null, good);
});

test('broken file sets create no version and say why', () => {
  const bad = {
    'never closed': '<file name="a.txt">\nhi',
    'could not be read': "<file name='a.txt'>\nhi\n</file>",
    'appears twice': `${file('a.txt', '1')}\n${file('A.txt', '2')}`,
    'both a file and a folder': `${file('a', '1')}\n${file('a/b', '2')}`,
    'is empty': file('a.txt', ''),
    'code fence': file('a.js', '```js\nx\n```'),
  };
  for (const [why, text] of Object.entries(bad)) {
    const r = findOutput(`<output>\n${text}\n</output>`);
    assert.equal(r.output, null, why);
    assert.ok(r.error.includes(why), r.error);
  }
});

test('the readable form shows every file whole, even with fences inside', () => {
  const text = readableOutput(`Hi\n\n${file('a.md', 'x\n```js\ny\n```\nz')}`);
  assert.equal(text, 'Hi\n\n**`a.md`**\n\n````\nx\n```js\ny\n```\nz\n````');
  assert.equal(readableOutput('plain'), 'plain');
});

test('files are created once, and edits by the user are kept', async () => {
  const folder = path.join(root, 'result');
  const output = `${file('src/ação.txt', 'Olá')}\n${file('r.pdf', '# T')}`;
  const pages = [];
  const toPdf = async (html) => { pages.push(html); return Buffer.from('%PDF-fake'); };
  const made = await deliver(folder, output, { toPdf });
  assert.deepEqual(made.map((m) => m.error), [null, null]);
  assert.equal(readFileSync(path.join(folder, 'src', 'ação.txt'), 'utf8'), 'Olá\n');
  writeFileSync(made[0].path, 'edited');
  await deliver(folder, output, { toPdf });
  assert.equal(readFileSync(made[0].path, 'utf8'), 'edited');
  assert.equal(pages.length, 1);
  const [one, two] = [copyAll(folder, root, 'id'), copyAll(folder, root, 'id')];
  assert.notEqual(one, two);
  assert.deepEqual(readdirSync(two).sort(), ['r.pdf', 'src']);
  assert.equal(readFileSync(path.join(two, 'src', 'ação.txt'), 'utf8'), 'edited');
});

test('one file that fails does not stop the others', async () => {
  const folder = path.join(root, 'half');
  const made = await deliver(folder, `${file('r.pdf', 'x')}\n${file('a.txt', 'x')}`, { toPdf: async () => { throw new Error('no printer'); } });
  assert.deepEqual(made.map((m) => m.error), ['no printer', null]);
  assert.ok(existsSync(path.join(folder, 'a.txt')) && !existsSync(path.join(folder, 'r.pdf')));
});

test('the PDF page carries no HTML, image or odd link from the AI', () => {
  const page = pdfPage('<script>x</script>\n\n![a](https://x/y.png)\n\n[j](javascript:alert(1)) [f](file:///c:/x) [w](https://ok.example)');
  const body = page.slice(page.indexOf('<body>'));
  assert.ok(!/<script|<img|href="(javascript|file)/i.test(body));
  assert.ok(body.includes('href="https://ok.example"'));
});
