'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const bank = require('./daily-canon-bank.js');

const output = path.join(__dirname,'../outputs');
const gameFile = 'earth-online-game.html';
const regular = '#order-slips';
const drill = '#order-drill-slips';
const catalogue = new Map(bank.map(card => [card.id,card]));
const officialKey = 'earth-online-canon-order-v1';
const plan = ['独立排对','借线索排对','顺序有误'];
const show = (p, selector) => p.locator(selector+':visible').waitFor();
const enter = (p, selector) => p.locator(selector).press('Enter');
const order = (p, list) => p.locator(list+' > [data-slip]').evaluateAll(rows => rows.map(row => row.dataset.slip));
const sorted = ids => ids.slice().sort((a,b) => catalogue.get(a).section-catalogue.get(b).section);
const slip = (p,list,id) => p.locator(list+' > [data-slip="'+id+'"]');

async function waitAt(page,list,id,slot) {
  await page.waitForFunction(([list,id,slot]) => document.querySelector(list)?.children[slot]?.dataset.slip===id,[list,id,slot]);
}
async function solve(page,list) {
  const target = sorted(await order(page,list));
  assert.equal(target.length,3);
  for (const [slot,id] of target.entries()) {
    let current = (await order(page,list)).indexOf(id);
    while (current>slot) {
      await slip(page,list,id).locator('[data-move="up"]').press('Enter');
      await waitAt(page,list,id,--current);
    }
  }
}

async function playOfficial(page,results) {
  const rounds=[];
  for (const result of results) {
    await show(page,'#order-edit');
    assert(!await page.locator('#order-drill-start').isVisible());
    const original=await order(page,regular);
    assert.notDeepEqual(original,sorted(original));
    const heading = await page.locator('#order-heading').innerText();
    const book = heading.match(/《(.+)》/)[1];
    if (result==='借线索排对') {
      await enter(page,'#order-hint');
      await show(page,'#order-clue');
    }
    if (result!=='顺序有误') await solve(page,regular);
    await enter(page,'#order-submit');
    assert((await page.locator('#order-verdict:visible').innerText()).includes(result));
    const source = await page.locator('#order-sources blockquote').allTextContents();
    assert.equal(source.length,3);
    rounds.push({original,book,source});
    await enter(page,'#order-next');
  }
  await show(page,'#order-score');
  return rounds;
}
async function saved(page) {
  return page.evaluate(key => Object.fromEntries(
    [key,key+':challenge',key+':peer',key+':challenge:peer'].map(k => [k,localStorage.getItem(k)])),officialKey);
}
async function checkScore(page,expected) {
  await show(page,'#order-score');
  assert.equal(await page.locator('#order-score').innerText(),'三题排对 2 题');
  assert.match(await page.locator('#order-breakdown').innerText(),/独立排对 1 题.*借线索排对 1 题/);
  assert.equal(await page.locator('#order-receipt').inputValue(),expected.receipt);
  assert.equal(await page.locator('#order-duel:visible').innerText(),expected.table);
  assert.deepEqual(await saved(page),expected.saved);
}
async function checkHand(page,round) {
  await show(page,'#order-drill-submit');
  assert((await page.locator('#order-drill-heading').innerText()).includes(round.book));
  assert.deepEqual(await order(page,drill),round.original);
  for (const selector of ['#order-score','#order-hint','#order-clue','#order-drill-verdict','#order-drill-sources a']) {
    assert.equal(await page.locator(selector+':visible').count(),0,'unexpected '+selector);
  }
}
async function progress(page,pass,mastered) {
  const text = await page.locator('#order-drill-progress').innerText();
  assert.match(text,new RegExp('第\\s*'+pass+'\\s*轮'));
  assert.match(text,new RegExp('已独立排对\\s*'+mastered+'\\s*/\\s*2\\s*题'));
}
async function openSource(page, expected) {
  const link = page.locator('#order-drill-sources a').first();
  const opened = page.waitForEvent('popup');
  await link.click();
  const reader = await opened;
  await reader.waitForFunction(quote => String(getSelection())===quote,expected);
  const closed = reader.waitForEvent('close');
  await reader.getByRole('button',{name:'回到游戏标签页'}).click();
  await closed;
}
async function rehearse(page,rounds,expected,mode) {
  const [assisted,missed] = rounds.slice(1);
  await enter(page,'#order-drill-start');
  await checkHand(page,assisted);
  await progress(page,1,0);
  assert(await page.locator('#order-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth));
  const first = assisted.original[0];
  await slip(page,drill,first).locator('[data-move="down"]').focus();
  await page.keyboard.press('Alt+ArrowDown');
  await waitAt(page,drill,first,1);
  assert.equal(await page.locator(':focus').evaluate(el=>el.closest('[data-slip]')?.dataset.slip),first);
  const edited = await order(page,drill);
  await page.reload();
  await show(page,'#order-drill-submit');
  assert.deepEqual(await order(page,drill),edited);
  await enter(page,'#order-drill-exit');
  await checkScore(page,expected);
  await enter(page,'#order-drill-start');
  await show(page,'#order-drill-submit');
  assert.deepEqual(await order(page,drill),edited);
  await slip(page,drill,first).locator('[data-move="up"]').press('Enter');
  await waitAt(page,drill,first,0);
  await enter(page,'#order-drill-submit');
  await show(page,'#order-drill-verdict');
  assert.deepEqual(await page.locator('#order-drill-sources blockquote').allTextContents(),assisted.source);
  const wrong = await page.locator('#order-drill-verdict').innerText();
  assert.match(wrong,/有误|排错/);
  await page.reload();
  assert.equal(await page.locator('#order-drill-verdict:visible').innerText(),wrong);
  await openSource(page,assisted.source[0]);
  assert.deepEqual(await saved(page),expected.saved);
  await enter(page,'#order-drill-next');
  await checkHand(page,missed);
  await progress(page,1,0);
  await solve(page,drill);
  await enter(page,'#order-drill-submit');
  await show(page,'#order-drill-verdict');
  assert.notEqual(await page.locator('#order-drill-verdict').innerText(),wrong);
  await progress(page,1,1);
  await enter(page,'#order-drill-next');
  await checkHand(page,assisted);
  await progress(page,2,1);
  await solve(page,drill);
  await enter(page,'#order-drill-submit');
  await show(page,'#order-drill-verdict');
  await enter(page,'#order-drill-next');
  await show(page,'#order-drill-done');
  await progress(page,2,2);
  assert.deepEqual(await saved(page),expected.saved);
  if (process.env.QA_EVIDENCE_DIR) {
    const dir=path.resolve(process.env.QA_EVIDENCE_DIR);
    fs.mkdirSync(dir,{recursive:true});
    await page.locator('#order-drill:visible').screenshot({path:path.join(dir,'order-drill-'+mode+'.png')});
    fs.writeFileSync(path.join(dir,'order-drill-'+mode+'.json'),JSON.stringify({
      mode,receipt:expected.receipt,originalBooks:rounds.map(r=>r.book),practiceBooks:[assisted.book,missed.book,assisted.book],
      sourceChecked:assisted.source[0],summary:await page.locator('#order-drill-done').innerText()
    },null,2));
  }
  await enter(page,'#order-drill-exit');
  await checkScore(page,expected);
}

async function exercise(browser,game,mode) {
  const offline = mode==='file';
  const options = {offline,viewport:{width:320,height:760},hasTouch:true,reducedMotion:'reduce'};
  const owner = await browser.newContext(options);
  const guest = await browser.newContext(options);
  const errors=[],external=[];
  try {
    for (const ctx of [owner,guest]) {
      ctx.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
      if (offline) ctx.on('request',r=>{if (/^https?:/.test(r.url())) external.push(r.url());});
    }
    const a=await owner.newPage(), b=await guest.newPage();
    await a.goto(game+'#canon-order');
    await a.locator('#order-sharing > summary').click();
    const invitation = await a.locator('#order-code').inputValue();
    await b.goto(game+'#canon-order');
    await enter(b,'#order-hint');
    await show(b,'#order-clue');
    await b.goto(game+'#canon-order='+invitation);
    await enter(b,'#order-accept');
    // Cover both save slots with real play. The other player's perfect result
    // also verifies the empty review queue and supplies an actual peer receipt.
    const player=offline?a:b, peer=offline?b:a;
    const rounds=await playOfficial(player,plan);
    await playOfficial(peer,Array(3).fill('独立排对'));
    assert.equal(await peer.locator('#order-drill-start').isVisible() && await peer.locator('#order-drill-start').isEnabled(),false);
    await show(peer,'#order-drill-note');
    assert.match(await peer.locator('#order-drill-note').innerText(),/均已独立排对/);
    await player.locator('#order-peer-receipt').fill(await peer.locator('#order-receipt').inputValue());
    await enter(player,'#order-compare');
    const expected = {receipt:await player.locator('#order-receipt').inputValue(),
      table:await player.locator('#order-duel:visible').innerText(),saved:await saved(player)};
    await rehearse(player,rounds,expected,mode);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    console.log('PASS '+mode+' retries only missed and assisted rounds, resumes at the saved arrangement, opens the exact source, and preserves official and peer results');
  } finally {await owner.close();await guest.close();}
}
async function main() {
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if (process.env.QA_LIVE_BASE) {
      const game=new URL(gameFile,process.env.QA_LIVE_BASE.replace(/\/?$/,'/')).href;
      await exercise(browser,game,'live');
      return;
    }
    const files = [gameFile,'html/yijing.html','html/zhuangzi.html','html/daodejing.html'];
    server=http.createServer((req,res)=>{
      const requested=new URL(req.url,'http://localhost').pathname;
      const file=files.find(name=>requested==='/earth-online/'+name);
      if (!file) {res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
      fs.createReadStream(path.join(output,file)).pipe(res);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    await exercise(browser,'http://127.0.0.1:'+server.address().port+'/earth-online/'+gameFile,'http');
    await exercise(browser,pathToFileURL(path.join(output,gameFile)).href,'file');
  } finally {await browser.close();if(server)await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
