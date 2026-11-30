'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const gameFile = path.resolve(__dirname, '../outputs/earth-online-game.html');
const normalKey = 'earth-online-canon-order-v1';
const visibleQuotes = page => page.locator('#order-slips [data-slip]').evaluateAll(rows =>
  rows.map(row => row.querySelector('blockquote').innerText));

async function run() {
  let server, browser;
  try {
    let base = process.env.QA_LIVE_BASE;
    if (!base) {
      server = http.createServer((req, res) => {
        if (new URL(req.url, 'http://localhost').pathname !== '/game/earth-online-game.html') {
          res.writeHead(404).end();
          return;
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        fs.createReadStream(gameFile).pipe(res);
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      base = 'http://127.0.0.1:' + server.address().port + '/game/';
    }
    const game = new URL('earth-online-game.html', base).href;
    browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
    const sender = await browser.newPage({viewport:{width:320,height:740},reducedMotion:'reduce'});
    const start = game + '?from=private-notes#canon-order';
    // A local release check can serve the preceding release on the same origin.
    if (process.env.QA_PREVIOUS_GAME && !process.env.QA_LIVE_BASE) {
      const old = fs.readFileSync(process.env.QA_PREVIOUS_GAME, 'utf8');
      await sender.route('**/earth-online-game.html*', route =>
        route.fulfill({contentType:'text/html; charset=utf-8', body:old}));
    }
    await sender.goto(start);
    await sender.locator('#order-slips blockquote').first().waitFor();
    const original = await visibleQuotes(sender);
    await sender.locator('#order-hint').click();
    await sender.locator('#order-clue:visible').waitFor();
    const saved = await sender.evaluate(key => localStorage.getItem(key), normalKey);
    assert(saved && JSON.parse(saved).hinted);
    if (process.env.QA_PREVIOUS_GAME && !process.env.QA_LIVE_BASE) {
      await sender.unroute('**/earth-online-game.html*');
      await sender.reload();
      await sender.locator('#order-clue:visible').waitFor();
      assert.deepEqual(await visibleQuotes(sender), original);
    }
    await sender.locator('#order-sharing > summary').click();
    await sender.locator('#order-qr > summary').click();
    const displayed = await sender.locator('#order-qr-image').screenshot();
    await sender.addScriptTag({path:require.resolve('jsqr')});
    const decoded = await sender.evaluate(async png => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + png;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return jsQR(pixels.data, pixels.width, pixels.height)?.data;
    }, displayed.toString('base64'));
    const code = await sender.locator('#order-code').inputValue();
    assert.equal(decoded, game + '#canon-order=' + code);
    assert.equal(await sender.evaluate(key => localStorage.getItem(key), normalKey), saved);
    const phone = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    await phone.goto(decoded);
    await phone.locator('#order-accept').tap();
    await phone.locator('#order-slips blockquote').first().waitFor();
    assert.deepEqual(await visibleQuotes(phone), original);
    assert.equal(await phone.locator('#order-clue').isVisible(), false);
    assert.equal(await phone.evaluate(key => localStorage.getItem(key), normalKey), null);
    console.log('PASS a narrow-screen QR screenshot decodes to the exact clean invitation and opens the same fresh hand');
  } finally {
    await browser?.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode=1; });
