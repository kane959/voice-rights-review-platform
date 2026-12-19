import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
};
const server = createServer(async (request, response) => {
  try {
    const requestPath = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const relative = requestPath === '/' ? 'index.html' : requestPath.slice(1);
    const filePath = path.resolve(root, relative);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    const body = await readFile(filePath);
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(filePath)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const baseUrl = `http://127.0.0.1:${server.address().port}/`;

let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('voice-rights-workspace-v2', JSON.stringify({ config: { address: '', rpc: '' }, history: {} }));
  });
  const page = await context.newPage();

  async function feedbackContains(expected) {
    await page.locator('#feedback').waitFor({ state: 'visible' });
    assert.match(await page.locator('#feedback').innerText(), new RegExp(expected));
  }

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-page="authorize"]').first().click();
  await page.locator('#authorize-form button[type="submit"]').click();
  await feedbackContains('已签发授权单');

  await page.locator('[data-page="submit"]').first().click();
  await page.locator('#load-sample').click();
  await page.locator('#audio-preview').waitFor({ state: 'visible' });
  assert.match(await page.locator('#audio-preview').getAttribute('src'), /^blob:/);

  await page.locator('#submit-audio').setInputFiles(path.join(root, 'README.md'));
  await feedbackContains('请选择音频文件');
  await page.locator('#load-sample').click();
  await page.locator('#submit-form button[type="submit"]').click();
  await feedbackContains('已送审');

  await page.locator('[data-page="review"]').first().click();
  await page.locator('#audio-preview').waitFor({ state: 'visible' });
  const hashes = await page.locator('strong.mono').allTextContents();
  assert.ok(hashes.some(hash => /^0x[a-f\d]{64}$/i.test(hash)), '浏览器指纹应包含 0x 前缀和 64 位十六进制摘要');
  await page.locator('#review-confirm').check();
  await page.locator('#approve').click();
  await feedbackContains('已通过');

  await page.locator('#verify-handoff').click();
  await page.locator('#verify-original').click();
  await page.locator('#verify-result').waitFor({ state: 'visible' });
  assert.match(await page.locator('#verify-result').innerText(), /文件匹配/);
  await page.locator('#audio-preview').waitFor({ state: 'visible' });

  await page.locator('#verify-other').click();
  await page.getByText('文件不匹配', { exact: true }).waitFor({ state: 'visible' });
  assert.match(await page.locator('#verify-result').innerText(), /文件不匹配/);
  console.log('Browser regression passed: preview, Worker hash, invalid audio, receipt match and mismatch.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

