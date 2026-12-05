'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const filename = 'earth-online-game.html';
const local = process.env.QA_GAME_FILE || path.join(__dirname, '../outputs', filename);
const evidence = process.env.QA_EVIDENCE_DIR;
const invite = '#run=N4IgbiBcBMA0IGcCmSAmUQBs0HMkCcBaARmJHnwHtsMB3AQ0wGsCQBfIA';
const replay = '#replay=R1.KYQwTgLgFgtMAeAHYATAlhNB7AdjATAHQAMAPgDaoDmwYMAjPaQO4jkDWtpAjgK5rAIAGmJC+A4aPGCRY-jNEgAxkqxgUAfQBGwcuTkTZ0yQYWmTiMMsxLgG8iAC2ic0fknjbw8SA.n9t1ev';
const earlyReturn = '#replay=R1.KYQwTgLgFgtMAeAHYATAlhNB7AdjATAHQAMAPhGMDijAIy2kDuIANgNbBilQgBe4KADT5BARwCuaYBEHFBANyoRxlQbUE9+YISIDGPHAHNgAfV1YAtohABnG2MnTZCpSuBqgA.5l3ygz';
// Read from the twelve visible station receipts in the v2.18.0 public replay.
// Column zero is the departure balance. The first tied loss of stamina is station five.
const reference = {
  stamina:{name:'体力', values:[78,85,70,76,80,64,66,72,76,62,78,71,55], low:12, drop:5},
  supply: {name:'补给', values:[54,39,42,25,35,38,49,54,65,67,49,58,61], low:3, drop:10},
  trust:  {name:'声望', values:[54,57,70,81,71,88,79,69,59,73,81,74,89], low:0, drop:4}
};
const snapshot = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));

async function completeOldJourney(page, url) {
  // Optional release check: play the actual previous HTML, then reload this same
  // URL with the new build and keep the browser's original save bytes.
  if (process.env.QA_PREVIOUS_GAME) {
    await page.route(url, route => route.fulfill({path:process.env.QA_PREVIOUS_GAME, contentType:'text/html;charset=utf-8'}));
  }
  await page.goto(url+invite);
  await page.locator('#exp-accept-shared').click();
  await page.locator('#exp-begin').click();
  for (let turn=1;turn<=12;turn++) {
    await page.locator('[data-route="quiet"]').click();
    await page.locator('[data-option="0"]').click();
    await page.locator('#exp-stage > .primary').click();
    if (turn===4) await page.locator('[data-relic="accord_bell"]').click();
    if (turn===8) await page.locator('[data-relic="practice_lamp"]').click();
  }
  if (process.env.QA_PREVIOUS_GAME) {
    assert.equal(await page.locator('.exp-station-replay').count(),0);
    await page.unroute(url);
  }
  const saved = await snapshot(page);
  assert.equal(JSON.parse(saved['earth-online-expedition-v2']).run.phase,'ending');
  await page.reload();
  return saved;
}

async function checkTable(chart, key) {
  const ref = reference[key];
  const select = chart.locator('[data-trend-resource]');
  await select.selectOption(key);
  assert.equal(await select.locator('option:checked').innerText(),ref.name);
  const rows = await chart.locator('tbody tr').evaluateAll(elements => elements.map(row => ({
    turn:Number(row.dataset.turn), value:row.cells[1].innerText.trim(),
    change:row.cells[2].innerText.trim().replace(/−/g,'-'), heading:row.cells[0].innerText.trim()
  })));
  assert.equal(rows.length,ref.values.length);
  for (let turn=0;turn<rows.length;turn++) {
    const row = rows[turn];
    assert.equal(row.turn,turn);
    assert.equal(row.value,String(ref.values[turn]),ref.name+' 第 '+turn+' 站结余');
    if (turn===0) {
      assert.match(row.heading,/出发/);
      assert.match(row.change,/^—$/);
    } else {
      assert.match(row.heading,new RegExp(String(turn)));
      assert.equal(Number(row.change),ref.values[turn]-ref.values[turn-1],ref.name+' 第 '+turn+' 站变化');
    }
  }
  for (const [mark,turn] of [['lowest',ref.low],['largestDrop',ref.drop]]) {
    const marker = chart.locator('[data-trend-mark="'+mark+'"]');
    assert.equal(await marker.getAttribute('data-turn'),String(turn));
    const amount = mark==='lowest' ? ref.values[turn] : ref.values[turn]-ref.values[turn-1];
    assert.equal(Number((await marker.locator('strong').innerText()).replace('−','-')),amount);
    const tieCount = mark==='largestDrop' ? {stamina:2,trust:3,supply:1}[key] : 1;
    if (tieCount>1) {
      assert.equal(await marker.locator('small').innerText(),'同值 '+tieCount+' 次，标出首次');
    } else {
      assert.equal(await marker.locator('small').count(),0);
    }
    if (turn===0) {
      assert.match(await marker.innerText(),/出发/);
      assert.equal(await marker.getByRole('button').count(),0);
    } else {
      assert.match(await marker.getByRole('button').innerText(),new RegExp(String(turn)));
    }
  }
}

async function inspect(page, chart, name) {
  const trigger = chart.locator(':scope > summary');
  assert.match(await trigger.innerText(),/远征行势图/);
  assert.equal(await chart.evaluate(el=>el.open),false);
  await trigger.press('Enter');
  await chart.locator('table').waitFor();
  for (const key of Object.keys(reference)) await checkTable(chart,key);
  await chart.locator('select').selectOption('supply');
  await chart.locator('select').press('Home');
  assert.equal(await chart.locator('select').inputValue(),'stamina','replay shortcuts must not swallow a native select key');
  await chart.locator('select').press('ArrowDown');
  assert.equal(await chart.locator('select').inputValue(),'supply');
  assert(await chart.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'chart fits the viewport');
  assert(await chart.locator('table').evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1),'numeric table is visible');
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const violations = await page.evaluate(async id => (await axe.run('#'+id, {
    runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}
  })).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,reason:n.failureSummary}))})),await chart.getAttribute('id'));
  assert.deepEqual(violations,[]);
  if (evidence) await chart.screenshot({path:path.join(evidence,'trend-'+name+'.png')});
}

async function formal(page,url,mode) {
  const saved = await completeOldJourney(page,url);
  const chart = page.locator('#exp-trend-result');
  await inspect(page,chart,mode+'-result');
  assert.equal(await chart.locator('[aria-current="step"]').count(),0);
  const third = chart.locator('[data-trend-mark="lowest"] button');
  await third.press('Enter');
  const target = page.locator('.exp-recap-station[data-turn="3"] h4');
  assert.match(await target.innerText(),/无人签名的清单/);
  assert(await target.evaluate(el=>el===document.activeElement));
  assert(await page.locator('.exp-recap').evaluate(el=>el.open));
  await chart.locator('tbody tr[data-turn="12"] button').press('Enter');
  assert.match(await page.locator(':focus').innerText(),/第 12 站.*两份不同的记录/);
  const replayLink = page.locator('.exp-recap-station[data-turn="12"] a.exp-station-replay');
  assert.equal(await replayLink.getAttribute('href'), replay + '&station=12');
  await replayLink.press('Enter');
  await page.locator('#exp-replay-dialog[open]').waitFor();
  assert.match(await page.locator('#exp-replay-position').innerText(), /第 12 \/ 12 站.*两份不同的记录/);
  await page.locator('#exp-replay-close').press('Enter');
  await page.locator('.exp-station-replay:focus').waitFor();
  assert(await replayLink.evaluate(el => document.activeElement === el));
  assert.deepEqual(await snapshot(page),saved);
  if (evidence && process.env.QA_PREVIOUS_GAME) {
    const digest = require('node:crypto').createHash('sha256')
      .update(fs.readFileSync(process.env.QA_PREVIOUS_GAME)).digest('hex');
    fs.writeFileSync(path.join(evidence,'trend-upgrade-'+mode+'.json'),JSON.stringify({
      mode,previousHTML:digest,phase:'ending',stations:12,storageBytesPreserved:true
    },null,2));
  }
}

async function currentTurn(chart,turn) {
  const current = chart.locator('[aria-current="step"]');
  assert.equal(await current.count(),1);
  assert.equal(await current.evaluate(el=>el.closest('tr').dataset.turn),String(turn));
}

async function shared(page,url,mode) {
  await page.goto(url);
  await page.locator('#exp-free-start').click();
  await page.locator('#exp-begin').click();
  await page.locator('[data-route="quiet"]').click();
  const original = await snapshot(page);
  await page.goto(url+replay);
  const chart = page.locator('#exp-trend-replay');
  await inspect(page,chart,mode+'-replay');
  const jump = page.locator('#exp-replay-jump');
  assert.equal(await jump.inputValue(),'0');
  await currentTurn(chart,1);
  await jump.selectOption('3');
  await currentTurn(chart,4);
  await page.locator('#exp-replay-next').press('Enter');
  await currentTurn(chart,5);
  await chart.locator('select').press('ArrowDown');
  assert.equal(await chart.locator('select').inputValue(),'trust');
  await currentTurn(chart,5);
  await chart.locator('select').press('ArrowUp');
  await chart.locator('[data-trend-mark="largestDrop"] button').press('Enter');
  const position = page.locator('#exp-replay-position');
  const title = await position.innerText();
  assert.match(title,/第 10 \/ 12 站.*被打乱的午饭/);
  await currentTurn(chart,10);
  assert(await position.evaluate(el=>el===document.activeElement));
  assert.match(await page.locator('#exp-replay-resources').innerText(),/补给 67 → 49/);
  const practice = page.locator('#exp-practice-start');
  assert.match(await practice.innerText(),/第 10 站/);
  await practice.press('Enter');
  const stage = page.locator('#exp-practice-stage');
  await stage.locator('[data-move="hazard"]').press('Enter');
  await stage.locator('[data-move="1"]').press('Enter');
  assert.equal(await stage.getAttribute('data-phase'),'feedback');
  await page.locator('#exp-practice-return').press('Enter');
  assert.equal(await position.innerText(),title);
  await currentTurn(chart,10);
  assert(await practice.evaluate(el=>el===document.activeElement));
  await page.locator('#exp-replay-close').press('Enter');
  assert.deepEqual(await snapshot(page),original,'the reader kept their active formal expedition');
  // This second v2.18 run ended on station six. Its trust never declined and
  // the last two balances both hit 100. A drop or a seventh station is fictional.
  await page.goto(url+earlyReturn);
  await chart.locator(':scope > summary').press('Enter');
  await chart.locator('select').selectOption('trust');
  assert.deepEqual(await chart.locator('tbody tr td:nth-child(2)').allInnerTexts(),['54','66','78','80','92','100','100']);
  const drop = chart.locator('[data-trend-mark="largestDrop"]');
  assert.match(await drop.innerText(),/全程没有下降/);
  assert.equal(await drop.getByRole('button').count(),0);
  assert.equal(await drop.getAttribute('data-turn'),null);
  assert.equal(await chart.locator('[data-trend-mark="lowest"]').getAttribute('data-turn'),'0');
  await chart.locator('tbody tr[data-turn="6"] button').press('Enter');
  assert.match(await position.innerText(),/第 6 \/ 6 站/);
  await currentTurn(chart,6);
  await page.locator('#exp-replay-close').press('Enter');
  assert.deepEqual(await snapshot(page),original);
}

async function exercise(browser,url,mode) {
  const scenarios = [];
  for (const [fn,width] of [[formal,1280],[shared,320]]) {
    const context = await browser.newContext({viewport:{width,height:840},reducedMotion:'reduce',offline:mode==='file'});
    try {
      const page = await context.newPage(), errors = [], network = [];
      page.on('pageerror',err=>errors.push(err.message));
      if (mode==='file') page.on('request',req=>{if (/^https?:/.test(req.url())) network.push(req.url());});
      await fn(page,url,mode);
      assert.deepEqual(errors,[]); assert.deepEqual(network,[]);
      scenarios.push({flow:fn.name,width,rowsPerResource:13,resources:3,storageUnchanged:true,violations:[]});
      console.log('PASS '+mode+' '+(fn===formal?'结算的新旧存档逐站比对三项余额，最低点与任意站可键盘定位':'320px 回放定位补给最大跌幅，接手改走支线并返回原站，正式存档逐字节不变'));
    } finally { await context.close(); }
  }
  if (evidence) fs.writeFileSync(path.join(evidence,'trend-'+mode+'.json'),JSON.stringify({mode,scenarios,reference},null,2));
}

async function main() {
  if (evidence) fs.mkdirSync(evidence,{recursive:true});
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if (process.env.QA_LIVE_BASE) {
      await exercise(browser,new URL(filename,process.env.QA_LIVE_BASE).href,'live');
      return;
    }
    if (!process.env.QA_GAME_FILE) {
      server = http.createServer((req,res)=>{
        if (req.url.split('?')[0]!=='/earth-online/'+filename) {res.writeHead(404).end();return;}
        res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}); fs.createReadStream(local).pipe(res);
      });
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      await exercise(browser,'http://127.0.0.1:'+server.address().port+'/earth-online/'+filename,'http');
    }
    await exercise(browser,pathToFileURL(local).href,'file');
  } finally {await browser.close();if (server) await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
