'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const packageFolder = process.env.QA_OUTPUT_DIR || (process.env.QA_GAME_FILE && path.dirname(process.env.QA_GAME_FILE));
const output = path.resolve(packageFolder || path.join(__dirname,'../outputs'));
const game = 'earth-online-game.html';
const evidence = process.env.QA_EVIDENCE_DIR;
// Original v2.19 receipts. Both contain literal '+' characters in their packed move logs.
const long = 'R1.KYQwTgLgFgtMAeAHYATAlhNB7AdjATAHQAMAPgDaoDmwYMAjPaQO4jkDWtpAjgK5rAIAGmJC+A4aPGCRY-jNEgAxkqxgUAfQBGwcuTkTZ0yQYWmTiMMsxLgG8iAC2ic0fknjbw8SA.n9t1ev';
const short = 'R1.KYQwTgLgFgtMAeAHYATAlhNB7AdjATAHQAMAPhGMDijAIy2kDuIANgNbBilQgBe4KADT5BARwCuaYBEHFBANyoRxlQbUE9+YISIDGPHAHNgAfV1YAtohABnG2MnTZCpSuBqgA.5l3ygz';
const invite = '#run=N4IgbiBcBMA0IGcCmSAmUQBs0HMkCcBaARmJHnwHtsMB3AQ0wGsCQBfIA';
const fragment = (code,turn) => '#replay='+code+(turn===undefined ? '' : '&station='+turn);
const store = page => page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));

async function position(page,turn,total) {
  const prefix = '第 '+turn+' / '+total+' 站';
  await page.waitForFunction(text => {
    const heading = document.getElementById('exp-replay-position');
    return heading?.checkVisibility() && heading.textContent.startsWith(text);
  },prefix);
  assert.equal(await page.locator('#exp-replay-jump').inputValue(),String(turn-1));
  return page.locator('#exp-replay-position').innerText();
}

async function senderFlow(page,base,mode) {
  const start = new URL(game,base).href;
  await page.goto(start+invite);
  await page.locator('#exp-accept-shared').click();
  await page.locator('#exp-begin').click();
  for (let turn=1;turn<=12;turn++) {
    await page.locator('[data-route="quiet"]').click();
    await page.locator('[data-option="0"]').click();
    await page.locator('#exp-stage > .primary').click();
    if (turn===4) await page.locator('[data-relic="accord_bell"]').click();
    if (turn===8) await page.locator('[data-relic="practice_lamp"]').click();
  }
  const saved = await store(page);
  await page.locator('.exp-recap > summary').press('Enter');
  const link = page.locator('#exp-recap-list [data-turn="10"] .exp-station-replay');
  await link.press('Enter');
  assert.match(await position(page,10,12),/被打乱的午饭/);
  await page.goBack();
  await page.locator('#exp-replay-dialog').waitFor({state:'hidden'});
  assert.deepEqual(await store(page),saved);
  // Re-enter at a different station before copying. Sharing the initial
  // address here would send the recipient to the third station.
  const third = page.locator('#exp-recap-list [data-turn="3"] .exp-station-replay');
  await third.press('Enter');
  await position(page,3,12);
  await page.locator('#exp-replay-jump').selectOption('9');
  await position(page,10,12);
  await page.locator('#exp-copy-station').press('Enter');
  let copied;
  if (mode==='file') {
    const fallback = page.locator('#exp-station-link');
    await fallback.waitFor();
    assert(await fallback.evaluate(el=>el===document.activeElement && el.readOnly &&
      el.selectionStart===0 && el.selectionEnd===el.value.length));
    copied = await fallback.inputValue();
    await fallback.press('Home');
    assert.match(await position(page,10,12),/被打乱的午饭/);
    assert(await fallback.evaluate(el=>el===document.activeElement));
  } else {
    await page.waitForFunction(()=>window.qaStationClipboard);
    copied = await page.evaluate(()=>window.qaStationClipboard);
    assert.equal(await page.locator('#exp-station-link').isVisible(),false);
  }
  const url = new URL(copied);
  assert.equal(url.hash,fragment(long,10));
  const expectedRoot = mode === 'live' ? new URL(base) : new URL('https://39.107.91.13/earth-online/');
  assert.equal(url.origin,expectedRoot.origin);
  assert.equal(url.pathname,expectedRoot.pathname);
  assert.equal(url.search,'');
  if (evidence) await page.screenshot({path:path.join(evidence,'station-share-'+mode+'.png')});
  await page.locator('#exp-replay-close').press('Enter');
  await page.waitForFunction(()=>document.activeElement.matches('.exp-station-replay'));
  assert(await third.evaluate(el=>el===document.activeElement));
  assert.deepEqual(await store(page),saved);
  return copied;
}

async function receiverFlow(page,base,mode,copied) {
  const gameURL = new URL(game,base).href;
  await page.goto(gameURL);
  await page.locator('#exp-free-start').click();
  await page.locator('#exp-begin').click();
  await page.locator('[data-route="quiet"]').click();
  const saved = await store(page);
  const entry = mode==='file' ? new URL('index.html',base).href : base;
  // Local mirrors use the same public fragment on the distributable index.
  await page.goto(mode==='live' ? copied : entry+new URL(copied).hash,{waitUntil:'commit'});
  const title = await position(page,10,12);
  assert.match(title,/被打乱的午饭/);
  assert.match(await page.locator('#exp-replay-resources').innerText(),/补给 67 → 49/);
  await page.reload();
  assert.equal(await position(page,10,12),title);
  await page.locator('#exp-practice-start').press('Enter');
  const stage = page.locator('#exp-practice-stage');
  await stage.locator('[data-move="hazard"]').press('Enter');
  await stage.locator('[data-move="1"]').press('Enter');
  assert.equal(await stage.getAttribute('data-phase'),'feedback');
  await page.locator('#exp-practice-return').press('Enter');
  assert.equal(await position(page,10,12),title);
  assert.deepEqual(await store(page),saved);
  await page.evaluate(()=>{window.qaDocumentMarker = 1;});
  const navigate = hash => page.evaluate(value=>new Promise(resolve=>{
    window.addEventListener('hashchange',()=>resolve(),{once:true});
    location.hash=value;
  }),hash);
  await navigate(fragment(long,3));
  assert.match(await position(page,3,12),/无人签名的清单/);
  assert.equal(await page.evaluate(()=>window.qaDocumentMarker),1);
  for (const turn of ['0','wat','10&station=2','7']) {
    await navigate(fragment(short,turn));
    await position(page,1,6);
    assert.match(await page.locator('#exp-replay-summary').innerText(),/已显示第 1 站/);
  }
  await navigate(fragment(short,6));
  await position(page,6,6);
  await navigate(fragment(long));
  assert.match(await position(page,1,12),/渡口只剩一格/);
  await page.locator('#exp-replay-close').press('Enter');
  await page.locator('.exp-code-entry > summary').press('Enter');
  const input = page.locator('#exp-code-input');
  await input.fill(copied);
  await input.press('Enter');
  assert.equal(await position(page,10,12),title);
  await page.locator('#exp-replay-close').press('Enter');
  await input.fill(long);
  await input.press('Enter');
  await position(page,1,12);
  await page.locator('#exp-replay-close').press('Enter');
  assert.deepEqual(await store(page),saved);
  return title;
}

async function exercise(browser,base,mode) {
  const options={viewport:{width:320,height:800},reducedMotion:'reduce',offline:mode==='file'};
  const sender=await browser.newContext(options);
  const receiver=await browser.newContext(options);
  try {
    // Isolate clipboard writes so the acceptance run never changes a tester's clipboard.
    await sender.addInitScript(denied=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{
        if (denied) throw new DOMException('Clipboard blocked','NotAllowedError');
        window.qaStationClipboard=text;
      }}});
    },mode==='file');
    const a=await sender.newPage(), b=await receiver.newPage();
    const errors=[],remote=[];
    for(const page of [a,b]) {
      page.on('pageerror',error=>errors.push(error.message));
      if(mode==='file') page.on('request',req=>{if (/^https?:/.test(req.url())) remote.push(req.url());});
    }
    const copied=await senderFlow(a,base,mode);
    console.log('PASS '+mode+' 正式战报分享第十站，链接只含原回放与站号，复制或手动选取后原档一致');
    const title=await receiverFlow(b,base,mode,copied);
    assert.deepEqual(errors,[]); assert.deepEqual(remote,[]);
    console.log('PASS '+mode+' 独立接收端经首页定位第十站并练习返回，兼容旧口令、短局及非法站号');
    if (evidence) fs.writeFileSync(path.join(evidence,'station-link-'+mode+'.json'),JSON.stringify({
      mode,copied,title,clipboard:mode==='file'?'selected-on-denial':'writeText',savesPreserved:true,errors,remote
    },null,2));
  } finally {await sender.close();await receiver.close();}
}

async function main() {
  if(evidence)fs.mkdirSync(evidence,{recursive:true});
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if(process.env.QA_LIVE_BASE) {await exercise(browser,process.env.QA_LIVE_BASE,'live');return;}
    if(!packageFolder) {
      server=http.createServer((req,res)=>{
        const file={'/earth-online/':'index.html','/earth-online/earth-online-game.html':game}[new URL(req.url,'http://localhost').pathname];
        if(!file){res.writeHead(404).end();return;}
        res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
        fs.createReadStream(path.join(output,file)).pipe(res);
      });
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      await exercise(browser,'http://127.0.0.1:'+server.address().port+'/earth-online/','http');
    }
    await exercise(browser,pathToFileURL(output+path.sep).href,'file');
  } finally {if(server)await new Promise(resolve=>server.close(resolve));await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
