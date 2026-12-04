(() => {
  'use strict';
  const engine = window.EarthCanonOrder;
  const practice = window.EarthCanonOrderDrill;
  const get = name => document.getElementById('order-' + name);
  const dialog = get('dialog');
  const names = ['甲简','乙简','丙简'];
  const bookName = id => window.EarthDailyCanon.books[id];
  let state = null;
  const challengeKey = engine.storageKey + ':challenge';
  const invitePrefix = '#canon-order=';
  const cache = new Map();
  const temporary = new Set();
  let slot = engine.storageKey;
  let activeHash = null;
  let inviteSeed = null;
  let offeredAgainst = null;
  let generation = 0;
  let busy = false;
  const peerCache = new Map();
  const drillCache = new Map();
  let drill = null;
  let displayedPeer = '';
  const outcomeLabels = {independent:'独立排对', assisted:'借线索排对', wrong:'顺序有误'};

  function fresh() {
    let seed = crypto.getRandomValues(new Uint32Array(1))[0];
    if (seed === state?.seed) seed = (seed + 1) >>> 0;
    return engine.create(seed);
  }
  function readSlot(key) {
    if (temporary.has(key)) return {saved:cache.get(key) || null, issue:'unavailable'};
    try {
      const raw = localStorage.getItem(key);
      const saved = raw === null ? null : engine.restore(JSON.parse(raw));
      return {saved, issue:raw !== null && !saved ? 'invalid' : null};
    } catch (error) {
      return error instanceof SyntaxError ? {saved:null, issue:'invalid'} :
        {saved:cache.get(key) || null, issue:'unavailable'};
    }
  }
  function read() {
    const {saved,issue} = readSlot(slot);
    if (issue === 'unavailable') temporary.add(slot);
    if (!issue) cache.set(slot,saved);
    return saved;
  }
  function personalProgress() {
    const {saved,issue} = readSlot(engine.storageKey);
    if (!saved) return {status:issue || 'empty', answered:0};
    return {status:engine.phase(saved) === 'finished' ? 'finished' : 'partial', answered:saved.answers.length};
  }
  window.EarthCanonOrderPage = Object.freeze({personalProgress});
  function save(next) {
    state = next;
    cache.set(slot,next);
    if (!temporary.has(slot)) {
      try { localStorage.setItem(slot, JSON.stringify(next)); }
      catch { temporary.add(slot); }
    }
  }
  function locked(action) {
    if (!navigator.locks || temporary.has(slot)) return action();
    let entered = false;
    return navigator.locks.request(slot, () => { entered = true; action(); }).catch(error => {
      if (entered || error.name !== 'SecurityError') throw error;
      action();
    });
  }
  function slipName(round, id) { return names[round.cards.findIndex(card => card.id === id)]; }
  function sequence(round, ids) { return ids.map(id => slipName(round,id)).join(' → '); }
  function byId(round,id) { return round.cards.find(card => card.id === id); }
  function orderAnalysis(round, submitted, id) {
    const {correctPairs, reversedPairs, steps} = window.EarthCanonOrderAnalysis.analyze(round,submitted);
    const name = cardId => slipName(round,cardId);
    const panel = document.createElement(reversedPairs.length ? 'details' : 'p');
    panel.className = 'order-analysis';
    panel.dataset.analysis = '';
    if (id) panel.id = id;
    const score = document.createElement('span');
    score.dataset.analysisScore = '';
    score.textContent = correctPairs + ' / 3';
    if (!reversedPairs.length) {
      panel.append('先后关系排对 ',score,' 组。');
      return panel;
    }

    const summary = document.createElement('summary');
    const count = document.createElement('span');
    count.append('先后排对 ',score,' 组');
    summary.append('错序讲评 ',count);
    const pairs = document.createElement('ul');
    pairs.dataset.analysisPairs = '';
    pairs.setAttribute('aria-label','排反的先后关系');
    for (const {earlier,later} of reversedPairs) {
      const pair = document.createElement('li');
      pair.dataset.earlier = earlier;
      pair.dataset.later = later;
      const yours = document.createElement('span');
      const book = document.createElement('span');
      yours.textContent = '你的顺序　' + name(later) + '在' + name(earlier) + '前';
      book.textContent = '原书顺序　' + name(earlier) + '在' + name(later) + '前';
      pair.append(yours,book);
      pairs.append(pair);
    }

    const status = document.createElement('p');
    status.dataset.analysisStep = '';
    status.setAttribute('role','status');
    const list = document.createElement('ol');
    list.dataset.analysisOrder = '';
    list.setAttribute('aria-label','这一步的简序');
    const controls = document.createElement('div');
    controls.className = 'order-analysis-controls';
    const prev = document.createElement('button'), next = document.createElement('button');
    prev.type = next.type = 'button';
    prev.textContent = '前一步';
    next.textContent = '下一步';
    prev.dataset.analysisPrev = '';
    next.dataset.analysisNext = '';
    controls.append(prev,next);
    panel.append(summary,pairs,status,list,controls);
    const last = steps.length - 1;
    let index = 0;
    function showStep(at) {
      index = at;
      const {order,moved,before} = steps[index];
      const focused = document.activeElement;
      prev.disabled = index === 0;
      next.disabled = index === last;
      const change = index === 0 ? '你的排列' : name(moved) + ' 移到 ' + name(before) + ' 前';
      status.textContent = '第 ' + index + ' / ' + last + ' 步 · ' + change +
        (index === last ? '，已与原书一致。' : index === 0 ? '。逐步交换相邻两简。' : '。');
      list.replaceChildren(...order.map((cardId,position) => {
        const row = document.createElement('li'), label = document.createElement('b');
        row.dataset.card = cardId;
        if (cardId === moved || cardId === before) row.className = 'order-analysis-swapped';
        label.textContent = (position + 1) + ' · ' + name(cardId);
        row.append(label,byId(round,cardId).prompt);
        return row;
      }));
      if (focused === next && next.disabled) prev.focus();
      if (focused === prev && prev.disabled) next.focus();
    }
    prev.addEventListener('click',() => showStep(index-1));
    next.addEventListener('click',() => showStep(index+1));
    showStep(0);
    return panel;
  }
  function answerSummary(item, index, round) {
    const result = engine.isCorrect(state.seed, index, item.order)
      ? (item.hinted ? '借线索排对' : '独立排对') : '顺序有误';
    return result + '。你的排列：' + sequence(round,item.order) + '。';
  }
  function sourceRows(round) {
    return round.solution.map((id,i) => {
      const card=byId(round,id), li=document.createElement('li');
      const label=document.createElement('span');
      label.className='order-slip-label';
      label.textContent=(i+1)+' · '+slipName(round,id);
      const quote=document.createElement('blockquote'); quote.textContent=card.text;
      const link=document.createElement('a');
      link.className='order-source';
      window.EarthDailyCanonPage.sourceLink(card,link,'canon-order');
      li.append(label,quote,link);
      return li;
    });
  }
  function slips(round, order) {
    return order.map((id,index) => {
      const card=byId(round,id), name=slipName(round,id);
      const li=document.createElement('li'); li.dataset.slip=id;
      const text=document.createElement('div'), label=document.createElement('span');
      label.className='order-slip-label'; label.textContent=(index+1)+' · '+name;
      const quote=document.createElement('blockquote'); quote.textContent=card.prompt;
      text.append(label,quote);
      const controls=document.createElement('div'); controls.className='order-controls';
      for (const [direction,delta,word] of [['up',-1,'上移'],['down',1,'下移']]) {
        const button=document.createElement('button'); button.type='button';
        button.dataset.move=direction; button.textContent=delta===1?'↓':'↑';
        button.setAttribute('aria-label',word+name+'，当前第 '+(index+1)+' 位');
        button.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
        button.title=word+name+'（Alt + ↑ / ↓）';
        button.disabled=index+delta<0 || index+delta>=order.length;
        controls.append(button);
      }
      li.append(text,controls);
      return li;
    });
  }
  function arrange(round) {
    get('slips').replaceChildren(...slips(round,state.order));
    get('hint').hidden=state.hinted;
    get('clue').hidden=!state.hinted;
    get('clue').textContent=state.hinted
      ? '线索：'+slipName(round,round.hint[0])+'所在章节早于'+slipName(round,round.hint[1])+'。' : '';
  }
  function readPeer() {
    const key=slot+':peer';
    if (!temporary.has(key)) {
      try {
        const code=localStorage.getItem(key);
        peerCache.set(key,code?.length===15 ? code : '');
      } catch { temporary.add(key); }
    }
    return peerCache.get(key) || '';
  }
  function writePeer(code) {
    const key=slot+':peer';
    peerCache.set(key,code);
    if (temporary.has(key)) return;
    try {
      if (code) localStorage.setItem(key,code);
      else localStorage.removeItem(key);
    } catch { temporary.add(key); }
  }
  function renderDuel(code) {
    const data=engine.compareReceipt(state,code);
    const ok=data.status==='ok';
    displayedPeer=ok ? code : '';
    get('duel').hidden=!ok;
    get('duel-storage').hidden=!temporary.has(slot+':peer');
    get('duel-rows').replaceChildren();
    get('compare').textContent=ok?'更新对照':'对照成绩';
    if (!ok) return;
    engine.rounds(state.seed).forEach((round,index)=>{
      const row=document.createElement('tr'), heading=document.createElement('th');
      const number=document.createElement('span');
      number.textContent='第 '+(index+1)+' 题';
      heading.scope='row';
      heading.append(number,'《'+bookName(round.bookId)+'》');
      row.append(heading);
      for (const result of [data.own[index],data.peer[index]]) {
        const cell=document.createElement('td');
        cell.dataset.outcome=result;
        cell.textContent=outcomeLabels[result];
        row.append(cell);
      }
      get('duel-rows').append(row);
    });
    for (const side of ['own','peer']) {
      get('duel-'+side).textContent=data[side].filter(result=>result!=='wrong').length+' / 3 题';
    }
  }
  function clearReceiptForm() {
    get('receipt-form').reset();
    get('peer-receipt').removeAttribute('aria-invalid');
    get('receipt-error').hidden=true;
  }
  function resetResults() {
    displayedPeer='';
    get('duel-sync').textContent='';
    clearReceiptForm();
    get('receipt').value='';
    get('receipt-copy-status').textContent='';
    get('duel').hidden=true;
    get('duel-rows').replaceChildren();
    get('duel-own').textContent='';
    get('duel-peer').textContent='';
  }
  // Normal and invited games each have a single, tab-local practice slot.
  function readDrill() {
    const key=slot+':drill';
    if (!temporary.has(key)) {
      try {
        const raw=sessionStorage.getItem(key);
        drillCache.set(key,raw && raw.length<32000 ? JSON.parse(raw) : null);
      } catch (error) {
        if (error instanceof SyntaxError) drillCache.delete(key);
        else temporary.add(key);
      }
    }
    const saved=drillCache.get(key);
    if (!saved || typeof saved.active!=='boolean') return null;
    const run=practice.restore(state,saved.run);
    return run ? {active:saved.active,run} : null;
  }
  function writeDrill(run,active) {
    const key=slot+':drill', record={active,run};
    drillCache.set(key,record);
    if (!temporary.has(key)) {
      try {sessionStorage.setItem(key,JSON.stringify(record));}
      catch {temporary.add(key);}
    }
  }
  function clearDrillView() {
    drill=null;
    get('drill').hidden=true;
    get('drill-slips').replaceChildren();
    get('drill-sources').replaceChildren();
    get('drill-analysis-slot').replaceChildren();
    get('drill-verdict').textContent='';
    get('drill-pick').textContent='';
  }
  function clearOriginalAnswers() {
    get('recap').replaceChildren();
    get('slips').replaceChildren();
    get('analysis-slot').replaceChildren();
    get('sources').replaceChildren();
    get('verdict').textContent='';
    get('pick').textContent='';
    get('clue').textContent='';
  }
  function renderDrill(focus) {
    clearOriginalAnswers();
    const {mastered,total}=practice.progress(drill);
    const done=drill.phase==='finished', editing=drill.phase==='arrange';
    get('drill').hidden=false;
    get('finished').hidden=true;
    get('turn').hidden=true;
    get('sharing').hidden=true;
    get('return-normal').hidden=true;
    get('title').textContent='排简重练';
    get('drill-progress').textContent='第 '+drill.pass+' 轮 · 已独立排对 '+mastered+' / '+total+' 题';
    get('drill-edit').hidden=!editing;
    get('drill-reveal').hidden=editing || done;
    get('drill-done').hidden=!done;
    get('drill-storage').hidden=!temporary.has(slot+':drill');
    get('drill-sources').replaceChildren();
    get('drill-analysis-slot').replaceChildren();
    get('drill-slips').replaceChildren();
    get('drill-verdict').textContent='';
    get('drill-pick').textContent='';
    if (done) {
      get('drill-heading').textContent='重练完成';
    } else {
      const index=drill.queue[0], round=engine.rounds(state.seed)[index];
      get('drill-heading').textContent='原卷第 '+(index+1)+' 题 · 《'+bookName(round.bookId)+'》';
      if (editing) get('drill-slips').replaceChildren(...slips(round,drill.order));
      else {
        const correct=engine.isCorrect(state.seed,index,drill.order);
        get('drill-verdict').textContent=correct?'独立排对了。':'顺序有误，下一轮再试这题。';
        get('drill-pick').textContent='这次的排列：'+sequence(round,drill.order)+'。';
        get('drill-analysis-slot').append(orderAnalysis(round,drill.order,'order-drill-analysis'));
        get('drill-sources').replaceChildren(...sourceRows(round));
        get('drill-next').textContent=mastered===total?'查看重练结果':drill.queue.length===1?'进入下一轮':'下一题';
      }
    }
    if (focus) get(!done && !editing?'drill-verdict':'drill-heading').focus();
  }
  function drillEntry(saved) {
    const run=saved?.run || practice.create(state);
    const count=run.targets.length, done=run.phase==='finished';
    const button=get('drill-start');
    get('drill-note').textContent=!count?'三题均已独立排对。':done
      ? '本卷的 '+count+' 道待巩固题已完成重练。'
      : '有 '+count+' 道题曾排错或借过线索，可再试一次。';
    button.hidden=done;
    button.textContent=saved?'继续重练':'重练待巩固题';
  }
  function render(focus) {
    clearOriginalAnswers();
    const phase=engine.phase(state);
    const rounds=engine.rounds(state.seed);
    const challenged = slot === challengeKey;
    get('title').textContent=challenged?'原典排简 · 同卷挑战':'原典排简';
    get('storage').hidden=!temporary.has(slot);
    get('invite').hidden=true;
    get('sharing').hidden=false;
    get('again').hidden=challenged;
    get('return-normal').hidden=!challenged;
    setShare(state.seed);
    get('turn').hidden=phase==='finished';
    get('finished').hidden=phase!=='finished';
    get('edit').hidden=phase!=='arrange';
    get('reveal').hidden=phase!=='reveal';
    if (phase==='finished') {
      const savedDrill=readDrill();
      if (savedDrill?.active) {
        drill=savedDrill.run;
        renderDrill(focus);
        return;
      }
      clearDrillView();
      drillEntry(savedDrill);
      get('receipt').value=engine.encodeReceipt(state);
      renderDuel(readPeer());
      const summary=engine.summary(state);
      get('score').textContent='三题排对 '+summary.correct+' 题';
      get('breakdown').textContent='独立排对 '+summary.independent+' 题 · 借线索排对 '+summary.assisted+' 题';
      const groups=rounds.map((round,index)=>{
        const section=document.createElement('section'), heading=document.createElement('h4');
        heading.textContent='第 '+(index+1)+' 题 · 《'+bookName(round.bookId)+'》';
        const result=document.createElement('p'); result.textContent=answerSummary(state.answers[index],index,round);
        const list=document.createElement('ol'); list.setAttribute('aria-label','馆藏章节顺序');
        list.append(...sourceRows(round));
        section.append(heading,result,orderAnalysis(round,state.answers[index].order),list);
        return section;
      });
      get('recap').replaceChildren(...groups);
      if (focus) get('score').focus();
      return;
    }
    clearDrillView();
    if (get('receipt').value) resetResults();
    const round=rounds[state.index];
    get('heading').textContent='第 '+(state.index+1)+' / 3 题 · 《'+bookName(round.bookId)+'》';
    if (phase==='arrange') {
      arrange(round);
      if (focus) get('heading').focus();
    } else {
      const item=state.answers[state.index];
      get('verdict').textContent=engine.isCorrect(state.seed,state.index,item.order)
        ? (item.hinted?'借线索排对了。':'独立排对了。') : '顺序有误。';
      get('pick').textContent='你的排列：'+sequence(round,item.order)+'。';
      get('analysis-slot').append(orderAnalysis(round,item.order,'order-analysis'));
      get('sources').replaceChildren(...sourceRows(round));
      get('next').textContent=state.index===rounds.length-1?'查看成绩':'下一题';
      if (focus) get('verdict').focus();
    }
  }
  function withCurrent(action) {
    if (!dialog.open || busy || !state) return;
    busy=true;
    const view=generation;
    const expected=JSON.stringify(state);
    Promise.resolve(locked(()=>{
      if (!dialog.open || view!==generation) return;
      const saved=read();
      if (slot===challengeKey && saved?.seed!==inviteSeed) { showInvite(saved); return; }
      const current=saved || state;
      if (JSON.stringify(current)!==expected) {
        state=current; render(true); get('live').textContent='已显示另一标签页的最新进度。'; return;
      }
      action(current);
    })).finally(()=>{if (view===generation) busy=false;});
  }
  function mutate(action,after) {
    withCurrent(current=>{
      const next=action(current);
      if (next===current) return;
      save(next); render(!after);
      if (after) after();
    });
  }
  function mutateDrill(action,after) {
    withCurrent(current=>{
      if (!drill || engine.phase(current)!=='finished') return;
      const next=action(drill);
      if (next===drill) return;
      drill=next;
      writeDrill(drill,true);
      renderDrill(!after);
      if (after) after();
    });
  }
  function move(button,delta,training) {
    const id=button.closest('[data-slip]').dataset.slip;
    const list=get(training?'drill-slips':'slips');
    const change=training ? mutateDrill : mutate;
    change(s=>(training?practice:engine).move(s,id,delta),()=>{
      const row=Array.from(list.children).find(item=>item.dataset.slip===id);
      const candidate=row.querySelector('[data-move="'+button.dataset.move+'"]');
      (candidate.disabled?row.querySelector('button:enabled'):candidate).focus();
      const index=training?drill.queue[0]:state.index;
      const position=(training?drill:state).order.indexOf(id)+1;
      get('live').textContent=slipName(engine.rounds(state.seed)[index],id)+'已移至第 '+position+' 位。';
    });
  }
  for (const list of [get('slips'),get('drill-slips')]) {
    const training=list===get('drill-slips');
    list.addEventListener('click',event=>{
      const button=event.target.closest('[data-move]');
      if (button && !button.disabled) move(button,button.dataset.move==='up'?-1:1,training);
    });
    list.addEventListener('keydown',event=>{
      const button=event.target.closest('[data-move]');
      if (!button || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !['ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      move(button,event.key==='ArrowUp'?-1:1,training);
    });
  }
  get('hint').addEventListener('click',()=>mutate(engine.useHint,()=>get('clue').focus()));
  get('submit').addEventListener('click',()=>mutate(engine.submit));
  get('next').addEventListener('click',()=>mutate(engine.next));
  get('again').addEventListener('click',()=>mutate(()=>{get('review').open=false;return fresh();}));
  get('drill-start').addEventListener('click',()=>withCurrent(current=>{
    if (engine.phase(current)!=='finished') return;
    const run=readDrill()?.run || practice.create(current);
    if (run.phase==='finished') return;
    drill=run;
    writeDrill(drill,true);
    renderDrill(true);
  }));
  get('drill-submit').addEventListener('click',()=>mutateDrill(practice.submit));
  get('drill-next').addEventListener('click',()=>mutateDrill(practice.next));
  get('drill-exit').addEventListener('click',()=>withCurrent(()=>{
    if (!drill) return;
    writeDrill(drill,false);
    render(true);
  }));
  function withCurrentPeer(action) {
    const expected=displayedPeer;
    withCurrent(current=>{
      if (engine.phase(current)!=='finished') return;
      const code=readPeer();
      const latest=engine.decodeReceipt(code)?.seed===current.seed ? code : '';
      if (latest!==expected) {
        renderDuel(latest);
        get('duel-sync').textContent='另一标签页已更新对照。请核对后再操作。';
        if (!latest) get('peer-receipt').focus();
        return;
      }
      get('duel-sync').textContent='';
      action(current);
    });
  }
  get('receipt-form').addEventListener('submit',event=>{
    event.preventDefault();
    const field=get('peer-receipt');
    const code=field.value.trim().replace(/[a-z]/g,letter=>letter.toUpperCase());
    withCurrentPeer(current=>{
      const comparison=engine.compareReceipt(current,code);
      if (comparison.status!=='ok') {
        const error=get('receipt-error');
        error.textContent=comparison.status==='different'
          ? '这份回执来自另一卷。请向朋友核对同卷口令。'
          : '回执无效。请粘贴朋友结算页上的完整 PR1 回执。';
        error.hidden=false;
        field.setAttribute('aria-invalid','true');
        field.focus();
        return;
      }
      writePeer(code);
      clearReceiptForm();
      renderDuel(code);
      get('duel-title').focus();
    });
  });
  get('peer-receipt').addEventListener('input',()=>{
    get('peer-receipt').removeAttribute('aria-invalid');
    get('receipt-error').hidden=true;
  });
  get('duel-clear').addEventListener('click',()=>withCurrentPeer(()=>{
    writePeer('');
    renderDuel('');
    clearReceiptForm();
    get('peer-receipt').focus();
    get('live').textContent='已撤下朋友的成绩。';
  }));
  function setShare(seed) {
    const code=engine.encodeChallenge(seed);
    if (get('code').value===code) return;
    get('code').value=code;
    const web=location.protocol==='https:' || location.protocol==='http:';
    let shareURL='';
    if (web) {
      const url=new URL(location.href);
      url.username=''; url.password=''; url.search=''; url.hash=invitePrefix+code;
      shareURL=url.href;
    }
    get('link-field').hidden=!web;
    get('share-url').value=shareURL;
    get('copy').textContent=web?'复制挑战链接':'复制本卷口令';
    get('copy-status').textContent='';
    get('qr').hidden=!web;
    get('qr').open=false;
    get('qr-image').width=0;
    get('qr-error').hidden=true;
  }
  get('qr').addEventListener('toggle',()=>{
    const url=get('share-url').value;
    if (!get('qr').open || !url) return;
    try {
      window.EarthShareQR.draw(get('qr-image'),url);
      get('qr-image').hidden=false;
      get('qr-error').hidden=true;
    } catch {
      get('qr-image').hidden=true;
      get('qr-error').hidden=false;
    }
  });
  async function copyField(field,status) {
    const value=field.value;
    const view=generation;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      if (state && view===generation && field.value===value) status.textContent='已复制。';
    } catch {
      if (!state || view!==generation || field.value!==value || !dialog.open) return;
      field.focus(); field.select();
      status.textContent='已选中文字，可手动复制。';
    }
  }
  get('copy').addEventListener('click',()=>copyField(get('share-url').value ? get('share-url') : get('code'),get('copy-status')));
  get('receipt-copy').addEventListener('click',()=>copyField(get('receipt'),get('receipt-copy-status')));
  function visit(hash) {
    history.replaceState(history.state,'',hash);
    route();
  }
  get('join-form').addEventListener('submit',event=>{
    event.preventDefault();
    const field=get('join-code');
    const code=field.value.trim().replace(/[a-z]/g,letter=>letter.toUpperCase());
    const seed=engine.decodeChallenge(code);
    get('join-error').hidden=seed!==null;
    field.setAttribute('aria-invalid',String(seed===null));
    if (seed===null) {field.focus(); return;}
    const hash=invitePrefix+engine.encodeChallenge(seed);
    if (hash===activeHash) {
      get('sharing').open=false;
      render(true);
    } else visit(hash);
  });
  get('join-code').addEventListener('input',()=>{
    get('join-error').hidden=true;
    get('join-code').removeAttribute('aria-invalid');
  });
  get('return-normal').addEventListener('click',()=>visit('#canon-order'));
  get('entry').addEventListener('click',e=>{
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); history.pushState({fromOrderEntry:true},'','#canon-order'); route();
  });
  function close() {
    if (history.state?.fromOrderEntry) history.back();
    else location.replace('#expedition');
  }
  get('close').addEventListener('click',close);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  function showInvite(saved) {
    clearOriginalAnswers();
    clearDrillView();
    resetResults();
    state=null;
    offeredAgainst=saved?.seed ?? null;
    get('title').textContent='原典排简';
    get('invite').hidden=false;
    get('turn').hidden=true;
    get('finished').hidden=true;
    get('sharing').hidden=true;
    get('storage').hidden=!temporary.has(slot);
    get('return-normal').hidden=false;
    get('invite-error').hidden=inviteSeed!==null;
    get('accept').hidden=inviteSeed===null;
    get('invite-note').textContent=inviteSeed===null?'':saved
      ? '接受后，这份同卷会替换你上次接受的挑战。自己的排简会单独保留。'
      : '朋友邀请你排列同样的九段原文。接受后从第一题开始。';
    get('invite-title').focus();
  }
  get('accept').addEventListener('click',()=>{
    if (busy || state || inviteSeed===null || slot!==challengeKey) return;
    const view=generation;
    busy=true;
    Promise.resolve(locked(()=>{
      if (view!==generation) return;
      const current=read();
      if (current?.seed===inviteSeed) state=current;
      else {
        if ((current?.seed ?? null)!==offeredAgainst) {showInvite(current); return;}
        save(engine.create(inviteSeed));
      }
      render(true);
    })).finally(()=>{if(view===generation) busy=false;});
  });
  function route() {
    const hash=location.hash;
    if (hash===activeHash) return;
    clearOriginalAnswers();
    if (drill) writeDrill(drill,false);
    clearDrillView();
    activeHash=hash;
    const view=++generation;
    busy=false;
    state=null;
    resetResults();
    if (hash!=='#canon-order' && !hash.startsWith(invitePrefix)) {
      if(dialog.open) {dialog.close();get('entry').focus({preventScroll:true});}
      return;
    }
    slot=hash==='#canon-order' ? engine.storageKey : challengeKey;
    inviteSeed=slot===challengeKey ? engine.decodeChallenge(hash.slice(invitePrefix.length)) : null;
    if (!dialog.open) dialog.showModal();
    get('turn').hidden=true;
    get('finished').hidden=true;
    get('invite').hidden=true;
    get('sharing').hidden=true;
    get('sharing').open=false;
    get('join-form').reset();
    get('join-code').removeAttribute('aria-invalid');
    get('join-error').hidden=true;
    get('live').textContent='';
    get('return-normal').hidden=true;
    get('review').open=false;
    if (slot===challengeKey && inviteSeed===null) {showInvite(null); return;}
    locked(()=>{
      if (view!==generation || !dialog.open) return;
      const saved=read();
      if (slot===challengeKey && saved?.seed!==inviteSeed) {showInvite(saved); return;}
      if (saved) state=saved;
      else save(fresh());
      render(true);
    });
  }
  window.addEventListener('storage',event=>{
    if (dialog.open && state && engine.phase(state)==='finished' && (!event.key || event.key===slot+':peer')) {
      renderDuel(readPeer());
    }
    if (!dialog.open || busy || temporary.has(slot) || (event.key && event.key!==slot)) return;
    if (slot===challengeKey && inviteSeed===null) return;
    const latest=read();
    if (slot===challengeKey && !state && latest?.seed===inviteSeed) return;
    if (slot===challengeKey && latest?.seed!==inviteSeed) {showInvite(latest); return;}
    if (latest && JSON.stringify(state)!==JSON.stringify(latest)) {
      state=latest; render(true); get('live').textContent='已显示另一标签页的最新进度。';
    }
  });
  window.addEventListener('hashchange',route);
  window.addEventListener('popstate',route);
  route();
})();
