// Opens the real window with recorded AIs and uses it as a person would. Run with: npm run test:app
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.join(import.meta.dirname, '..');
const exe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');

async function open(t, args, { dir = mkdtempSync(path.join(os.tmpdir(), 'debate app ção ')), settings } = {}) {
  if (settings) writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(settings));
  // Without the user's PATH no real CLI can be found, so nothing here can spend quota.
  const env = { ...process.env, DEBATE_USER_DATA: dir, PATH: path.join(process.env.SystemRoot, 'System32') };
  delete env.Path;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ executablePath: exe, args: ['--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', root, ...args], env });
  const page = await app.firstWindow();
  page.setDefaultTimeout(25000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  t.after(async () => { await app.close().catch(() => {}); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
  return { app, page, dir, problems };
}

test('a recorded debate goes from the opening to the verdict window', async (t) => {
  const { app, page, dir, problems } = await open(t, ['--demo']);
  await page.waitForSelector('.badge');
  assert.equal(await page.locator('.badge').first().textContent(), 'OBJECTION!');
  await page.waitForSelector('#stamp:not([hidden])', { timeout: 50000 });
  assert.match(await page.textContent('#stamp'), /DEBATE CLOSED.*Both sides agree/);
  await page.waitForSelector('#verdict:not([hidden])');
  assert.equal(await page.textContent('#verdictTitle'), 'The Verdict');
  await page.evaluate(() => Promise.all(document.querySelector('#verdict').getAnimations().map((a) => a.finished)));
  const [verdict, panel] = await page.evaluate(() => ['#verdict', '.panel'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.right].map(Math.round); }));
  assert.ok(Math.abs(verdict[0] - panel[0]) < 25 && Math.abs(verdict[1] - panel[1]) < 25, 'the verdict stays over the panel');
  const file = path.join(dir, 'veredito ção.md');
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, file);
  await page.click('#saveButton');
  await page.waitForFunction(() => document.querySelector('#saveButton').textContent === 'Saved');
  assert.match(readFileSync(file, 'utf8'), /local SQLite/);
  await page.click('#viewDebate');
  await page.locator('.box .raw').first().click();
  assert.match(await page.textContent('#rawBody'), /```court[\s\S]*You are side A/);
  assert.deepEqual(problems, []);
});

test('tiebreak and two remands end with reservations', async (t) => {
  const { page, problems } = await open(t, ['--demo=reservations']);
  await page.waitForSelector('#stamp.amber:not([hidden])', { timeout: 50000 });
  await page.waitForSelector('#verdictWarning:not([hidden])');
  const talk = await page.textContent('#talk');
  for (const line of ['Order in the court!', 'OVERRULED', 'The court will review the record.', 'Remanded. Back to the floor.']) assert.ok(talk.includes(line), line);
  assert.deepEqual(problems, []);
});

test('pause, resume, stop, step in, close and reopen', async (t) => {
  const { page, problems } = await open(t, ['--demo']);
  await page.waitForSelector('.box');
  await page.click('#pauseButton');
  await page.waitForSelector('.recess');
  await page.click('#pauseButton');
  await page.waitForSelector('.recess', { state: 'detached' });
  await page.click('#stopButton');
  await page.waitForSelector('.recess');
  assert.match(await page.textContent('.recess h3'), /stopped/);
  const count = await page.locator('.box').count();
  await page.click('#homeButton');
  await page.click('#pastButton');
  await page.click('.session');
  await page.waitForSelector('.recess');
  assert.equal(await page.locator('.box').count(), count);
  await page.fill('#stepIn', '**Wait** <img src=x onerror=alert(1)>');
  await page.click('#sendButton');
  await page.waitForSelector('.box.user strong');
  assert.equal(await page.locator('.box.user .text img').count(), 0);
  assert.deepEqual(problems, []);
});

test('settings: themes, encrypted keys, missing CLIs explained', async (t) => {
  const { page, dir, problems } = await open(t, []);
  await page.waitForFunction(() => document.querySelectorAll('.ready').length === 3 && [...document.querySelectorAll('.ready')].every((n) => n.textContent && !/Checking/.test(n.textContent)));
  assert.match(await page.locator('.ready').first().textContent(), /Not installed/);
  await page.click('#startButton');
  assert.equal(await page.textContent('#startProblem'), 'Write the case first.');
  await page.click('#themeButton');
  await page.waitForSelector('body.holo');
  const key = 'sk-test-not-a-real-key';
  const back = await page.evaluate(async (k) => { await window.court.setKey('claude', k); return JSON.stringify(await window.court.boot()); }, key);
  assert.ok(!back.includes(key) && JSON.parse(back).ais.claude.hasKey);
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) assert.ok(!readFileSync(path.join(dir, f), 'utf8').includes(key), f);
  assert.deepEqual(problems, []);
});

test('a debate delivers files: created, listed, opened and saved elsewhere', async (t) => {
  const { app, page, dir, problems } = await open(t, ['--demo=files']);
  await page.waitForSelector('#verdictFiles li button', { timeout: 60000 });
  assert.deepEqual(await page.locator('#verdictFiles .file').allTextContents(), ['site/index.html', 'preços.csv', 'resumo.pdf']);
  const folder = await page.textContent('#verdictFiles .path');
  assert.ok(folder.startsWith(dir));
  assert.match(readFileSync(path.join(folder, 'site', 'index.html'), 'utf8'), /^<!doctype html>[\s\S]*<output>\n0,80\n<\/output>\n<\/html>\n$/);
  assert.equal(readFileSync(path.join(folder, 'preços.csv'), 'utf8'), 'produto;preço\npão francês;0,80\n');
  const pdf = readFileSync(path.join(folder, 'resumo.pdf'));
  assert.ok(pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 5000);
  if (process.env.KEEP_PDF) writeFileSync(process.env.KEEP_PDF, pdf);
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('pdf-')), []);

  const one = path.join(dir, 'cópia.csv');
  await app.evaluate(({ dialog, shell }, [file, into]) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [into] });
    shell.openPath = async (p) => { globalThis.opened = p; return ''; };
  }, [one, dir]);
  await page.locator('#verdictFiles li button').nth(1).click();
  await page.waitForFunction(() => document.querySelector('#verdictFiles .note').textContent.includes('cópia.csv'));
  assert.match(readFileSync(one, 'utf8'), /pão francês/);
  await page.click('#verdictFiles .buttons button:nth-child(2)');
  await page.waitForFunction(() => document.querySelector('#verdictFiles .note').textContent.includes('debate-'));
  const copy = readdirSync(dir).find((f) => f.startsWith('debate-'));
  assert.deepEqual(readdirSync(path.join(dir, copy)).sort(), ['preços.csv', 'resumo.pdf', 'site']);
  await page.click('#verdictFiles .buttons button:nth-child(1)');
  assert.equal(await app.evaluate(() => globalThis.opened), folder);
  if (process.env.KEEP_SHOT) await page.screenshot({ path: process.env.KEEP_SHOT });
  assert.deepEqual(problems, []);
});
