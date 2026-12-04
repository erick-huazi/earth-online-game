'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const output = path.resolve(__dirname, '../outputs');
const game = 'earth-online-game.html';
const index = 'index.html';

async function check(browser, base, mode) {
  const entry = mode === 'file' ? new URL(index, base).href : base;
  const options = {offline:mode === 'file', viewport:{width:320,height:740}, reducedMotion:'reduce'};
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    const previous = new URL(game + '#camp', base).href;
    await page.goto(previous);
    const date = '2026-11-29';
    await page.goto(entry + '?day=' + date + '#daily-canon', {waitUntil:'commit'});
    await page.locator('#canon-dialog[open]').waitFor();
    assert.equal(new URL(page.url()).pathname, new URL(game, base).pathname);
    assert.match(await page.locator('#canon-date').innerText(), new RegExp(date));
    await page.goBack();
    await page.waitForURL(previous);
    await page.goto(entry + '#canon-order=PJ1-000001A-69', {waitUntil:'commit'});
    await page.locator('#order-accept:visible').waitFor();
    assert.equal(new URL(page.url()).hash, '#canon-order=PJ1-000001A-69');
    await page.goto(entry + '?from=bookmark#play-hub', {waitUntil:'commit'});
    await page.waitForURL(new URL(game + '?from=bookmark#play-hub', base).href);
    await page.locator('#play-hub').waitFor();
    for (const [hash, dialog, link, next] of [
      ['#canon-calendar', 'calendar-dialog', 'hub-calendar', 'hub-transfer'],
      ['#canon-transfer', 'transfer-dialog', 'hub-transfer', 'start-game']
    ]) {
      const bookmark = await context.newPage();
      await bookmark.goto(entry + hash, {waitUntil:'commit'});
      await bookmark.locator('#' + dialog + '[open]').waitFor();
      await bookmark.keyboard.press('Escape');
      await bookmark.waitForURL(new URL(game + '#play-hub', base).href);
      await bookmark.waitForFunction(id => document.activeElement.id === id, link);
      await bookmark.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.equal(await bookmark.evaluate(() => document.activeElement.id), link);
      assert.equal(await bookmark.locator('dialog[open]').count(), 0);
      await bookmark.keyboard.press('Tab');
      assert.equal(await bookmark.evaluate(() => document.activeElement.id), next);
      await bookmark.close();
    }
  } finally { await context.close(); }

  const plain = await browser.newContext({...options, javaScriptEnabled:false});
  try {
    const page = await plain.newPage();
    await page.goto(entry);
    assert.equal(await page.getByRole('link', {name:'阅读典籍手册'}).getAttribute('href'), 'earth-online-manual.html#library');
  } finally { await plain.close(); }
  console.log('PASS ' + mode + ' entry retains dated editions, deck invitations, hub bookmarks and Back, with a reader link when scripts are disabled');
}

async function main() {
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if (process.env.QA_LIVE_BASE) {
      await check(browser, process.env.QA_LIVE_BASE.replace(/\/?$/, '/'), 'live');
      return;
    }
    server = http.createServer((req, res) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const filename = pathname === '/earth-online/' ? index : pathname === '/earth-online/' + game ? game : null;
      if (!filename) { res.writeHead(404).end(); return; }
      res.writeHead(200, {'Content-Type':'text/html;charset=utf-8'});
      fs.createReadStream(path.join(output, filename)).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    await check(browser, 'http://127.0.0.1:' + server.address().port + '/earth-online/', 'http');
    await check(browser, pathToFileURL(output + path.sep).href, 'file');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode=1;});
