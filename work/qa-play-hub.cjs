'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const gameFile = 'earth-online-game.html';
const gamePath = path.resolve(__dirname, '../outputs', gameFile);
const day = '2026-12-04';
const instant = new Date(day + 'T15:45:00Z');
const nextDay = new Date(day + 'T16:01:00Z');
const dailyKey = 'earth-online-daily-canon-v1:' + day;
const orderKey = 'earth-online-canon-order-v1';
const dailyLabel = '#hub-daily-status', orderLabel = '#hub-order-status';
const waitVisible = (page, selector) => page.locator(selector).waitFor({state:'visible'});
async function press(page, selector) {
  const control = page.locator(selector);
  await control.waitFor({state:'visible'});
  await control.press('Enter');
}
const answered = (n, total) => '已答 ' + n + ' / ' + total + ' 题';
const complete = n => '已完成 ' + n + ' / ' + n + ' 题';

async function status(page, selector, expected) {
  await page.waitForFunction(([id, wanted]) => document.querySelector(id)?.textContent.trim() === wanted,
    [selector, expected], {timeout:7000}).catch(async error => {
      throw new Error(selector + ' expected ' + expected + ', saw ' + await page.locator(selector).textContent(), {cause:error});
    });
}

async function savedAnswers(page) {
  return page.evaluate(() => Object.fromEntries(Object.keys(localStorage)
    .filter(k => /^earth-online-(daily-canon|canon-order)-v1/.test(k))
    .sort().map(k => [k,localStorage.getItem(k)])));
}

async function closeToHub(page, close, entry, esc=false) {
  if (esc) await page.keyboard.press('Escape');
  else await press(page, close);
  await page.waitForFunction(id => location.hash === '#play-hub' && !document.querySelector('dialog[open]') &&
    document.activeElement.id === id, entry.slice(1), {timeout:6000}).catch(async error => {
      const actual = await page.evaluate(() => [location.hash, document.activeElement.id, document.querySelector('dialog[open]')?.id]);
      throw new Error('returning to ' + entry + ', observed ' + JSON.stringify(actual), {cause:error});
    });
}

async function dailyAnswer(page) {
  await page.locator('[data-canon-choice]:enabled').first().press('Enter');
  await waitVisible(page, '#canon-feedback');
}

async function orderAnswer(page) {
  await press(page, '#order-submit');
  await waitVisible(page, '#order-verdict');
}

async function journey(browser, url, mode, evidence) {
  const ctx = await browser.newContext({viewport:{width:320,height:740}, reducedMotion:'reduce',
    timezoneId:'America/Los_Angeles', offline:mode === 'file'});
  const errors = [], network = [];
  ctx.on('page', page => page.on('pageerror', err => errors.push(err.message)));
  if (mode === 'file') ctx.on('request', req => {
    if (/^https?:/.test(req.url())) network.push(req.url());
  });
  try {
    const page = await ctx.newPage();
    await page.clock.setFixedTime(instant);
    await page.goto(url);
    await press(page, '#play-hub-entry');
    await page.waitForFunction(() => location.hash === '#play-hub');
    const hub = page.locator('#play-hub');
    await hub.waitFor({state:'visible'});
    assert.equal(await hub.locator('#canon-entry, #order-entry, #hub-calendar, #hub-transfer, #practice-entry, #start-game').count(), 6);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const boxes = await hub.locator('a, button').evaluateAll(elements => elements.filter(el => el.getClientRects().length)
      .map(el => {const r = el.getBoundingClientRect(); return [r.left, r.right];}));
    assert(boxes.every(([left,right]) => left >= -1 && right <= 321), 'all active hub controls fit the mobile viewport');
    await status(page, dailyLabel, '未开始');
    await status(page, orderLabel, '未开始');
    assert.deepEqual(await savedAnswers(page), {}, 'entering the hub must not create a round');
    for (const [entry,dialog,close] of [
      ['#hub-calendar','#calendar-dialog','#calendar-close'],
      ['#hub-transfer','#transfer-dialog','#transfer-close'],
      ['#practice-entry','#practice-dialog','#practice-close']]) {
      await press(page, entry);
      await waitVisible(page, dialog + '[open]');
      await closeToHub(page, close, entry, entry === '#hub-calendar');
    }
    assert.deepEqual(await savedAnswers(page), {}, 'viewing utilities must preserve untouched saves');

    // A second open hub must notice writes from the player tab without navigation or reload.
    const observer = await ctx.newPage();
    await observer.goto(url + '#play-hub');
    await press(page, '#canon-entry');
    await dailyAnswer(page);
    const quote = await page.locator('#canon-quote').innerText();
    await status(observer, dailyLabel, answered(1,5));
    await closeToHub(page, '#canon-close', '#canon-entry');
    await status(page, dailyLabel, answered(1,5));
    assert(!(await hub.innerText()).includes(quote), 'hub reveals no daily question');
    await page.reload();
    await status(page, dailyLabel, answered(1,5));
    await press(page, '#canon-entry');
    await waitVisible(page, '#canon-feedback');
    for (let i = 2; i <= 5; i++) {
      await press(page, '#canon-next');
      await dailyAnswer(page);
    }
    await status(observer, dailyLabel, answered(5,5));
    await press(page, '#canon-next');
    await waitVisible(page, '#canon-summary');
    await closeToHub(page, '#canon-close', '#canon-entry', true);
    await status(page, dailyLabel, complete(5));

    await press(page, '#order-entry');
    await orderAnswer(page);
    await closeToHub(page, '#order-close', '#order-entry');
    await status(page, orderLabel, answered(1,3));
    await status(observer, orderLabel, answered(1,3));
    const original = (await savedAnswers(page))[orderKey];
    const invite = await ctx.newPage();
    await invite.goto(url + '#canon-order=PJ1-000001A-69');
    await press(invite, '#order-accept');
    await orderAnswer(invite);
    await press(invite, '#order-next');
    await orderAnswer(invite);
    await invite.close();
    assert.equal((await savedAnswers(page))[orderKey], original, 'invitation keeps the personal deck');
    await page.reload();
    await status(page, orderLabel, answered(1,3));
    await press(page, '#order-entry');
    for (let i=2; i<=3; i++) {
      await press(page, '#order-next');
      await orderAnswer(page);
    }
    await status(observer, orderLabel, answered(3,3));
    await press(page, '#order-next');
    await waitVisible(page, '#order-score');
    await closeToHub(page, '#order-close', '#order-entry');
    await status(page, orderLabel, complete(3));
    const completeSaves = await savedAnswers(page);
    if (evidence) await hub.screenshot({path:path.join(evidence, 'play-hub-' + mode + '.png')});
    // Return to this open page after midnight in Shanghai while the browser is in California.
    await page.clock.setFixedTime(nextDay);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await status(page, dailyLabel, '未开始');
    await status(page, orderLabel, complete(3));
    assert.deepEqual(await savedAnswers(page), completeSaves);
    await press(page, '#canon-entry');
    assert.match(await page.locator('#canon-date').innerText(), /2026-12-05/);
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    if (evidence) fs.writeFileSync(path.join(evidence, 'play-hub-' + mode + '.json'), JSON.stringify({
      mode, narrowViewport:320, focusReturned:true, dailyComplete:true, personalComplete:true,
      inviteIsolated:true, tabSynchronized:true, shanghaiRollover:true, noSaveOnBrowse:true
    }, null, 2));
    console.log('PASS ' + mode + ' player hub preserves answer records, resumes both games, returns keyboard focus, and refreshes for other tabs and Shanghai midnight');
  } finally { await ctx.close(); }
}

async function abnormalStorage(browser, url, mode) {
  const ctx = await browser.newContext({offline:mode === 'file'});
  try {
    const page = await ctx.newPage();
    await page.clock.setFixedTime(instant);
    await page.goto(url + '#play-hub');
    await page.evaluate(([daily,order]) => {
      localStorage.setItem(daily, '{bad');
      localStorage.setItem(order, JSON.stringify({phase:'finished',answers:[1,2,3]}));
    }, [dailyKey, orderKey]);
    const damaged = await savedAnswers(page);
    await page.reload();
    for (const label of [dailyLabel,orderLabel]) {
      await status(page, label, '记录异常');
    }
    assert.deepEqual(await savedAnswers(page), damaged);
    await ctx.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get() {throw new DOMException('Storage blocked','SecurityError');}
    }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.reload();
    for (const label of [dailyLabel,orderLabel]) await status(page, label, '进度暂不可读');
    await press(page, '#canon-entry');
    await dailyAnswer(page);
    await closeToHub(page, '#canon-close', '#canon-entry');
    await status(page, dailyLabel, answered(1,5));
    await press(page, '#order-entry');
    await orderAnswer(page);
    await closeToHub(page, '#order-close', '#order-entry');
    await status(page, orderLabel, answered(1,3));
    assert.deepEqual(errors, []);
    console.log('PASS ' + mode + ' hub handles corrupt personal records and blocked local storage while both games remain playable');
  } finally { await ctx.close(); }
}

async function main() {
  const evidence = process.env.QA_EVIDENCE_DIR;
  if (evidence) fs.mkdirSync(evidence, {recursive:true});
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    let targets;
    if (process.env.QA_LIVE_BASE) {
      targets = [['live',new URL(gameFile, process.env.QA_LIVE_BASE.replace(/\/?$/, '/')).href]];
    } else {
      server = http.createServer((req,res) => {
        if (req.url.split('?')[0] !== '/earth-online/' + gameFile) {res.writeHead(404).end(); return;}
        res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
        fs.createReadStream(gamePath).pipe(res);
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      targets = [['http','http://127.0.0.1:' + server.address().port + '/earth-online/' + gameFile],
        ['file',pathToFileURL(gamePath).href]];
    }
    for (const [mode,url] of targets) {
      await journey(browser, url, mode, evidence);
      await abnormalStorage(browser, url, mode);
    }
  } finally {
    await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {console.error(error); process.exitCode=1;});
