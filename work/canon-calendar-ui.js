(() => {
  'use strict';
  const calendar = window.EarthCanonCalendar;
  const quiz = window.EarthDailyCanon;
  const daily = window.EarthDailyCanonPage;
  const get = id => document.getElementById('calendar-' + id);
  const dialog = get('dialog');
  const body = get('grid').tBodies[0];
  const prefix = 'earth-online-daily-canon-v1:';
  const entries = ['canon-calendar-link','practice-calendar','transfer-calendar','hub-calendar'];
  const labels = {empty:'未玩', partial:'进行中', finished:'已完成', future:'尚未开放', invalid:'记录异常'};
  const symbols = {empty:'○', partial:'◐', finished:'✓', future:'', invalid:'!'};
  let month, selected, today, view, recent, opener, timer, refreshFrame;
  let held = new Map(), available = true;

  function remember() {
    history.replaceState({...history.state, calendarMonth:month, calendarDay:selected, calendarOpener:opener}, '');
  }
  function loadDay(date) {
    let disk;
    if (available) {
      try { disk = localStorage.getItem(prefix + date); }
      catch { available = false; }
    }
    return [disk, held.get(date)];
  }
  function index() {
    held = new Map(Array.from(daily.savedRounds(), round=>[round.day,round]));
    available = true;
    const dates = new Set(held.keys());
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix)) dates.add(key.slice(prefix.length));
      }
    } catch { available = false; }
    recent = calendar.recentPartial(today, dates, loadDay);
    const months = [...new Set([...dates].filter(date=>quiz.isDay(date) && date<=today).map(date=>date.slice(0,7)))].sort().reverse();
    const jump = get('jump');
    jump.replaceChildren(new Option('选择月份',''), ...months.map(m=>new Option(m,m)));
    get('jump-label').hidden = !months.length;
  }
  function cell(date) { return body.querySelector('[data-calendar-day="'+date+'"]'); }
  function activate(date, focus) {
    const button = cell(date);
    if (!button || button.disabled) return;
    const previous = body.querySelector('[tabindex="0"]');
    if (previous) previous.tabIndex = -1;
    selected = date;
    button.tabIndex = 0;
    remember();
    if (focus) button.focus();
  }
  function render(focus) {
    view = calendar.monthView(month, today, loadDay);
    const [year,number] = month.split('-');
    get('month').textContent = year + ' 年 ' + Number(number) + ' 月';
    get('previous').disabled = !view.previous;
    get('next').disabled = !view.next;
    const s = view.stats;
    get('stats').textContent = '完成 ' + s.finished + ' 天 · 进行中 ' + s.partial + ' 天 · 首答 ' + s.correct + ' / ' + s.answered + ' 题正确';
    const rows = [];
    const count = Math.ceil((view.offset+view.days.length)/7)*7;
    for (let i=0; i<count; i++) {
      if (i % 7 === 0) rows.push(document.createElement('tr'));
      const td = rows.at(-1).insertCell();
      const item = view.days[i-view.offset];
      if (!item) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.disabled = item.status === 'future';
      if (item.status === 'invalid') button.setAttribute('aria-disabled','true');
      button.dataset.calendarDay = item.day;
      button.dataset.status = item.status;
      const score = item.answered ? '，已答 ' + item.answered + ' 题，答对 ' + item.correct + ' 题' : '';
      button.setAttribute('aria-label', year + ' 年 ' + Number(number) + ' 月 ' + Number(item.day.slice(-2)) + ' 日，' + labels[item.status] + score);
      if (item.day === today) button.setAttribute('aria-current','date');
      const mark = document.createElement('span');
      mark.className='calendar-day-mark';
      mark.setAttribute('aria-hidden','true');
      mark.textContent=symbols[item.status];
      button.append(String(Number(item.day.slice(-2))),mark);
      td.append(button);
    }
    body.replaceChildren(...rows);
    get('jump').value = [...get('jump').options].some(option=>option.value===month) ? month : '';
    get('resume').hidden = !recent;
    if (recent) get('resume').textContent = '继续 '+recent+' 的日卷 →';
    const notes = [];
    if (!available) notes.push('浏览器存储不可用，仅显示当前页保留的记录。');
    if (s.invalid) notes.push('本月有 '+s.invalid+' 天的记录无法读取，已标为 !。');
    get('notice').textContent=notes.join(' ');
    get('notice').hidden=!notes.length;
    activate(selected,focus);
  }
  function showMonth(target, wanted, focus=true) {
    if (!calendar.isMonth(target)) return;
    month = target>today.slice(0,7) ? today.slice(0,7) : target;
    const last = new Date(month+'-01T00:00:00Z');
    last.setUTCMonth(last.getUTCMonth()+1,0);
    const day = Math.min(wanted, last.getUTCDate(), month === today.slice(0,7) ? Number(today.slice(-2)) : 31);
    selected = month+'-'+String(day).padStart(2,'0');
    render(focus);
  }
  function play(date) {
    if (!quiz.isDay(date) || date>quiz.today()) return;
    if (date.slice(0,7) !== month) showMonth(date.slice(0,7),Number(date.slice(-2)),false);
    else activate(date,false);
    dialog.close();
    daily.openFromCalendar(date);
  }
  function addDays(date,delta) {
    const d = new Date(date+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+delta);
    const key = d.toISOString().slice(0,10);
    return quiz.isDay(key) && key<=today ? key : null;
  }
  body.addEventListener('click',e=>{
    const node=e.target.closest('[data-calendar-day]');
    if(node && !node.disabled && node.dataset.status !== 'invalid') play(node.dataset.calendarDay);
  });
  body.addEventListener('keydown',e=>{
    const node=e.target.closest('[data-calendar-day]');
    if (!node || e.altKey || e.metaKey || e.ctrlKey) return;
    const date=node.dataset.calendarDay;
    const dayNum=Number(date.slice(-2));
    const weekday=(view.offset+dayNum-1)%7;
    const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-weekday,End:6-weekday};
    if (e.key==='PageUp' || e.key==='PageDown') {
      e.preventDefault();
      const target=calendar.shiftMonth(month,(e.key==='PageUp'?-1:1)*(e.shiftKey?12:1));
      if (target && target<=today.slice(0,7)) showMonth(target,dayNum);
    } else if (Object.hasOwn(offsets,e.key)) {
      e.preventDefault();
      let target=addDays(date,offsets[e.key]);
      if (!target && e.key==='End') target=today;
      if (!target) return;
      if (target.slice(0,7)!==month) showMonth(target.slice(0,7),Number(target.slice(-2)));
      else activate(target,true);
    }
  });
  get('previous').addEventListener('click',()=>showMonth(view.previous,Number(selected.slice(-2))));
  get('next').addEventListener('click',()=>showMonth(view.next,Number(selected.slice(-2))));
  get('today').addEventListener('click',()=>showMonth(today.slice(0,7),Number(today.slice(-2))));
  get('jump').addEventListener('change',()=>showMonth(get('jump').value,1));
  get('resume').addEventListener('click',()=>play(recent));
  function refresh() {
    if (!dialog.open) return;
    today=quiz.today();
    index();
    showMonth(month,Number(selected.slice(-2)),body.contains(document.activeElement));
    clearTimeout(timer);
    timer=setTimeout(refresh,Math.max(1,Date.parse(today+'T16:00:00Z')+50-Date.now()));
  }
  function queueRefresh() {
    if (!dialog.open || refreshFrame) return;
    refreshFrame=requestAnimationFrame(()=>{refreshFrame=0; refresh();});
  }
  window.addEventListener('storage',e=>{if (!e.key || e.key.startsWith(prefix)) queueRefresh();});
  window.addEventListener('focus',queueRefresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) queueRefresh();});
  dialog.addEventListener('close',()=>{clearTimeout(timer);});
  for (const id of entries) {
    document.getElementById(id).addEventListener('click',e=>{
      if(e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
      if (id==='canon-calendar-link' && history.state?.earthCanonFromCalendar) {
        e.preventDefault(); history.back(); return;
      }
      opener=id;
    });
  }
  function close() {
    if (opener) { history.back(); return; }
    location.replace('#play-hub');
  }
  get('close').addEventListener('click',close);
  dialog.addEventListener('cancel',e=>{e.preventDefault(); close();});
  function route() {
    if (location.hash!=='#canon-calendar') {
      if(dialog.open) {
        dialog.close();
        const source=document.getElementById(opener);
        if(source?.getClientRects().length) source.focus({preventScroll:true});
        opener=null;
      }
      return;
    }
    if(dialog.open) return;
    today=quiz.today();
    const state=history.state || {};
    opener=entries.includes(state.calendarOpener)?state.calendarOpener:opener;
    const dated = opener === 'hub-calendar' ? null : new URL(location.href).searchParams.get('day');
    const requested=quiz.isDay(state.calendarDay)?state.calendarDay:quiz.isDay(dated)?dated:today;
    month=calendar.isMonth(state.calendarMonth)?state.calendarMonth:requested.slice(0,7);
    selected=requested;
    dialog.showModal();
    refresh();
    cell(selected)?.focus();
  }
  window.addEventListener('popstate',route);
  window.addEventListener('hashchange',route);
  route();
})();
