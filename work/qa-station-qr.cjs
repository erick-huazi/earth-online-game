'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

// This twelve-station R1 was shared before station links existed.
const code = 'R1.KYQwTgLgFgtMAeAHYATAlhNB7AdjATAHQAMAPgDaoDmwYMAjPaQO4jkDWtpAjgK5rAIAGmJC+A4aPGCRY-jNEgAxkqxgUAfQBGwcuTkTZ0yQYWmTiMMsxLgG8iAC2ic0fknjbw8SA.n9t1ev';
async function decodeVisibleQR(canvas) {
  const image = await canvas.screenshot();
  return canvas.evaluate(async (_, data) => {
    const capture = new Image();
    capture.src = data;
    await capture.decode();
    const copy = document.createElement('canvas');
    copy.width = capture.width;
    copy.height = capture.height;
    const ctx = copy.getContext('2d');
    ctx.drawImage(capture, 0, 0);
    const pixels = ctx.getImageData(0, 0, copy.width, copy.height);
    return jsQR(pixels.data, pixels.width, pixels.height)?.data;
  }, 'data:image/png;base64,' + image.toString('base64'));
}

async function test() {
  const live = process.env.QA_LIVE_BASE;
  const game = process.env.QA_GAME_FILE || path.resolve(__dirname, '../outputs/earth-online-game.html');
  const url = live ? new URL('earth-online-game.html', live).href : pathToFileURL(game).href;
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  try {
    const sender = await browser.newContext({viewport:{width:320,height:780}, offline:!live, reducedMotion:'reduce'});
    const page = await sender.newPage();
    const requests = [];
    page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
    await page.goto(url + '#replay=' + code + '&station=10');
    const panel = page.locator('#exp-station-qr');
    assert.equal(await panel.evaluate(el => el.open), false);
    await panel.locator('summary').press('Enter');
    await page.addScriptTag({path:require.resolve('jsqr')});
    const canvas = panel.locator('canvas');
    await canvas.waitFor();
    let decoded;
    for (const station of [10,11]) {
      if (station === 11) await page.locator('#exp-replay-next').click();
      const bounds = await canvas.boundingBox();
      assert(bounds.width > 0 && bounds.x >= 0 && bounds.x + bounds.width <= 320);
      decoded = new URL(await decodeVisibleQR(canvas));
      assert.equal(decoded.origin, new URL(live || 'https://39.107.91.13/').origin);
      assert.equal(decoded.search, '');
      assert.equal(decoded.hash, '#replay=' + code + '&station=' + station);
    }
    if (live) {
      const phone = await browser.newPage({viewport:{width:375,height:812}});
      await phone.goto(decoded.href);
      assert.match(await phone.locator('#exp-replay-position').innerText(), /第 11 \/ 12 站.*码头的窄巷/);
    } else assert.deepEqual(requests, []);
    console.log('PASS ' + (live ? 'live' : 'file') + ' 320px 实际二维码画面解码至第十站，翻站后解码至第十一站');
  } finally { await browser.close(); }
}
test().catch(error => {console.error(error); process.exitCode = 1;});
