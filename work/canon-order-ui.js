(() => {
  'use strict';
  const engine = window.EarthCanonOrder;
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

  function fresh() {
    let seed = crypto.getRandomValues(new Uint32Array(1))[0];
    if (seed === state?.seed) seed = (seed + 1) >>> 0;
    return engine.create(seed);
  }
  function read() {
    if (temporary.has(slot)) return cache.get(slot) || null;
    try {
      const raw = localStorage.getItem(slot);
      const saved = raw ? engine.restore(JSON.parse(raw)) : null;
      cache.set(slot,saved);
      return saved;
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      temporary.add(slot);
      return cache.get(slot) || null;
    }
  }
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
  function arrange(round) {
    const rows=state.order.map((id,index) => {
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
        button.disabled=index+delta<0 || index+delta>=state.order.length;
        controls.append(button);
      }
      li.append(text,controls);
      return li;
    });
    get('slips').replaceChildren(...rows);
    get('hint').hidden=state.hinted;
    get('clue').hidden=!state.hinted;
    get('clue').textContent=state.hinted
      ? '线索：'+slipName(round,round.hint[0])+'所在章节早于'+slipName(round,round.hint[1])+'。' : '';
  }
  function render(focus) {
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
      const summary=engine.summary(state);
      get('score').textContent='三题排对 '+summary.correct+' 题';
      get('breakdown').textContent='独立排对 '+summary.independent+' 题 · 借线索排对 '+summary.assisted+' 题';
      const groups=rounds.map((round,index)=>{
        const section=document.createElement('section'), heading=document.createElement('h4');
        heading.textContent='第 '+(index+1)+' 题 · 《'+bookName(round.bookId)+'》';
        const result=document.createElement('p'); result.textContent=answerSummary(state.answers[index],index,round);
        const list=document.createElement('ol'); list.setAttribute('aria-label','馆藏章节顺序');
        list.append(...sourceRows(round)); section.append(heading,result,list); return section;
      });
      get('recap').replaceChildren(...groups);
      if (focus) get('score').focus();
      return;
    }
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
      get('sources').replaceChildren(...sourceRows(round));
      get('next').textContent=state.index===rounds.length-1?'查看成绩':'下一题';
      if (focus) get('verdict').focus();
    }
  }
  function mutate(action,after) {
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
      const next=action(current);
      if (next===current) return;
      save(next); render(!after);
      if (after) after();
    })).finally(()=>{if (view===generation) busy=false;});
  }
  function move(button,delta) {
    const id=button.closest('[data-slip]').dataset.slip;
    mutate(s=>engine.move(s,id,delta),()=>{
      const row=Array.from(get('slips').children).find(item=>item.dataset.slip===id);
      const candidate=row.querySelector('[data-move="'+button.dataset.move+'"]');
      (candidate.disabled?row.querySelector('button:enabled'):candidate).focus();
      get('live').textContent=slipName(engine.rounds(state.seed)[state.index],id)+'已移至第 '+(state.order.indexOf(id)+1)+' 位。';
    });
  }
  get('slips').addEventListener('click',event=>{
    const button=event.target.closest('[data-move]');
    if (button && !button.disabled) move(button,button.dataset.move==='up'?-1:1);
  });
  get('slips').addEventListener('keydown',event=>{
    const button=event.target.closest('[data-move]');
    if (!button || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    move(button,event.key==='ArrowUp'?-1:1);
  });
  get('hint').addEventListener('click',()=>mutate(engine.useHint,()=>get('clue').focus()));
  get('submit').addEventListener('click',()=>mutate(engine.submit));
  get('next').addEventListener('click',()=>mutate(engine.next));
  get('again').addEventListener('click',()=>mutate(()=>{get('review').open=false;return fresh();}));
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
  get('copy').addEventListener('click',async()=>{
    const field=get('share-url').value ? get('share-url') : get('code');
    const value=field.value;
    try {
      await navigator.clipboard.writeText(value);
      if (state && field.value===value) get('copy-status').textContent='已复制。';
    } catch {
      if (!state || field.value!==value || !dialog.open) return;
      field.focus(); field.select();
      get('copy-status').textContent='已选中文字，可手动复制。';
    }
  });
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
    activeHash=hash;
    const view=++generation;
    busy=false;
    state=null;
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
