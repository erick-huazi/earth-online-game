'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const game = 'earth-online-game.html';
const file = path.join(__dirname, '../outputs', game);
const invite = '#run=N4IgbiBcBMA0IGcCmSAmUQBs0HMkCcBaARmJHnwHtsMB3AQ0wGsCQBfIA';
const saveKey = 'earth-online-expedition-v2';
const metrics = ['stamina','supply','trust','insight'];
const saved = page => page.evaluate(key => localStorage.getItem(key), saveKey);
const run = async page => JSON.parse(await saved(page)).run;

// Independent fixture from the shipped v2.17 "渡口只剩一格" content, before
// route cost and the walker's footwear. All three choices have distinct totals.
const options = [
  {label:'用口粮换下一班船的预订', action:[8,-13,3,5]},
  {label:'先运自己的物资，约定回头接人', action:[-3,13,-9,7]},
  {label:'轻装游到对岸，把船位留给同伴', action:[-14,5,12,6]}
];
function firstStation(option) {
  const parts = [
    {action:option.action[0],travel:-3,swift_sandals:2},
    {action:option.action[1],travel:-2}, {action:option.action[2]}, {action:option.action[3]}
  ];
  return parts.map((terms,i)=>({before:[78,54,54,0][i],terms}));
}

// After four climbs and collecting 同声铃, both the zero floor and upper
// bound affect this station. A net-zero stamina result still has three causes.
const fifthStation = [
  {before:24,terms:{action:10,travel:-12,swift_sandals:2}},
  {before:6,terms:{action:-15,travel:-8,lowerLimit:17}},
  {before:98,terms:{action:7,accord_bell:4,upperLimit:-9}},
  {before:60,terms:{action:7,routeBonus:7}}
];
function number(text) {
  const value = text.trim().replace(/−/g,'-');
  assert.match(value,/^[+-]?\d+$/);
  return Number(value);
}

async function checkRows(page, expected) {
  const ledger = page.locator('#exp-action-ledger');
  const result = {};
  await ledger.locator('[data-ledger-metric="stamina"]').waitFor();
  assert.equal(await ledger.locator('[data-ledger-metric]').count(),4);
  for (const [i,key] of metrics.entries()) {
    const metric = ledger.locator('[data-ledger-metric="'+key+'"]');
    const {before,terms} = expected[i];
    const delta = Object.values(terms).reduce((a,b)=>a+b,0);
    for (const [field,value] of Object.entries({before,delta,after:before+delta})) {
      assert.equal(number(await metric.locator('[data-'+field+']').innerText()),value,key+' '+field);
    }
    const actual = {};
    for (const row of await metric.locator('[data-source]').all()) {
      const source = await row.getAttribute('data-source');
      assert(!Object.hasOwn(actual,source),'one entry per contributor');
      actual[source]=number(await row.locator('[data-amount]').innerText());
      assert.match(await row.innerText(),/[\u3400-\u9fff]/,'every amount has a visible source name');
    }
    assert.deepEqual(actual,terms,key+' sources');
    result[key] = before+delta;
  }
  return result;
}
async function toggle(page) {
  await page.locator('#exp-action-ledger > summary').press('Enter');
}
async function expectSaved(page, previous) {
  assert.equal(await saved(page),previous,'viewing or navigating the ledger must not write a move');
}
async function start(page,url) {
  await page.goto(url+invite);
  await page.locator('#exp-accept-shared').click();
  await page.locator('#exp-begin').click();
  const state = await run(page);
  assert.equal(state.seed,'ledger-11');
  assert.equal(state.role,'walker');
}
async function first(page,url,mode,dir) {
  await start(page,url);
  await page.locator('[data-route="quiet"]').click();
  assert.equal(await page.locator('#exp-stage-title').innerText(),'渡口只剩一格');
  const ledger = page.locator('#exp-action-ledger'), select = page.locator('#exp-ledger-option');
  const before = await saved(page);
  assert.equal(await ledger.evaluate(el=>el.open),false);
  await toggle(page);
  await select.waitFor();
  assert.equal(await select.locator('option').count(),3);
  const choices=[];
  for (const [i,option] of options.entries()) {
    await select.selectOption(String(i));
    assert((await select.locator('option:checked').innerText()).includes(option.label));
    choices.push(await checkRows(page,firstStation(option)));
  }
  for (const key of ['1','b','3']) await ledger.locator('summary').press(key);
  await select.press('a');
  await select.press('Escape');
  await expectSaved(page,before);
  await select.selectOption('0');
  await checkRows(page,firstStation(options[0]));
  assert(await ledger.evaluate(el => el.scrollWidth<=el.clientWidth+1));
  if(dir) await ledger.screenshot({path:path.join(dir,'ledger-'+mode+'.png')});
  await toggle(page);
  await expectSaved(page,before);
  await page.locator('#exp-stage-title').focus();
  await page.keyboard.press('a');
  await page.locator('.exp-feedback').waitFor();
  const receipt = await saved(page), next = JSON.parse(receipt).run;
  assert.equal(next.turn,1);
  assert.equal(next.actions.length,2);
  assert.equal(next.lastOutcome.label,options[0].label);
  const {insight,...resources}=choices[0];
  assert.deepEqual(next.resources,resources);
  assert.equal(next.insight,insight);
  for (const reload of [false,true]) {
    if(reload) await page.reload();
    assert.equal(await ledger.evaluate(el=>el.open),false);
    await toggle(page);
    assert.equal(await select.count(),0);
    assert((await ledger.locator('[data-ledger-choice]').innerText()).includes(options[0].label));
    assert.deepEqual(await checkRows(page,firstStation(options[0])),choices[0]);
    await ledger.locator('summary').press('1');
    await toggle(page);
    await expectSaved(page,receipt);
  }
  await page.locator('#exp-stage > .primary').click();
  assert.equal((await run(page)).phase,'route');
  assert.equal(await ledger.count(),0);
  return choices;
}
async function limits(page,url) {
  await start(page,url);
  for (let station=1; station<=5; station++) {
    await page.locator('[data-route="hazard"]').click();
    if (station===5) break;
    await page.locator('[data-option="0"]').click();
    await page.locator('#exp-stage > .primary').click();
    if(station===4) await page.locator('[data-relic="accord_bell"]').click();
  }
  const before = await saved(page);
  await toggle(page);
  await checkRows(page,fifthStation);
  await expectSaved(page,before);
  await page.locator('[data-option="0"]').click();
  await toggle(page);
  await checkRows(page,fifthStation);
  assert.deepEqual((await run(page)).resources,{stamina:24,supply:0,trust:100});
  await page.locator('#exp-stage > .primary').click();
  assert.equal((await run(page)).ending.id,'resupply');
  assert.equal(await page.locator('#exp-action-ledger').count(),0);
}
async function exercise(browser,url,mode) {
  const dir=process.env.QA_EVIDENCE_DIR;
  if(dir) fs.mkdirSync(dir,{recursive:true});
  const report={mode,seed:'ledger-11'};
  for (const scenario of [first,limits]) {
    const ctx=await browser.newContext({offline:mode==='file',viewport:{width:320,height:740},reducedMotion:'reduce'});
    try {
      const page=await ctx.newPage(), errors=[], network=[];
      page.on('pageerror',error=>errors.push(error.message));
      if(mode==='file') page.on('request',req=>{if(/^https?:/.test(req.url()))network.push(req.url());});
      if(scenario===first) report.choices=await first(page,url,mode,dir);
      else await limits(page,url);
      assert.deepEqual(errors,[]); assert.deepEqual(network,[]);
      console.log('PASS '+mode+' '+(scenario===first?'三种行动的四项账目匹配旧版基础值，键盘试算、提交、刷新保留真实选择':'第五站体力净零、补给归零、声望封顶和两枚书印的实际贡献与结局一致'));
    } finally {await ctx.close();}
  }
  if(dir) fs.writeFileSync(path.join(dir,'ledger-'+mode+'.json'),JSON.stringify({...report,verifiedCutoffs:true,keyboard:true,refresh:true},null,2));
}
async function main() {
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if(process.env.QA_LIVE_BASE) {
      await exercise(browser,new URL(game,process.env.QA_LIVE_BASE.replace(/\/?$/,'/')).href,'live');
      return;
    }
    server=http.createServer((req,res)=>{
      if(new URL(req.url,'http://localhost').pathname!=='/earth-online/'+game){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    await exercise(browser,'http://127.0.0.1:'+server.address().port+'/earth-online/'+game,'http');
    await exercise(browser,pathToFileURL(file).href,'file');
  } finally {await browser.close();if(server) await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
