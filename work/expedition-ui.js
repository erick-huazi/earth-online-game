(()=>{'use strict';
const E=window.EarthExpedition,recap=window.EarthExpeditionRecap,L=window.LZString,$=id=>document.getElementById(id),KEY='earth-online-expedition-v2';
const names={stamina:'体力',supply:'补给',trust:'声望'},glyphs={walker:'行',planner:'谋',envoy:'和'};
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,cls,fn)=>{const b=node('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;};
const day=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const manualLinks=document.querySelectorAll('header a[href^="earth-online-manual.html"], footer a[href^="earth-online-manual.html"]');
const seedDay=()=> 'day-'+day();
const freshSeed=()=>{const a=new Uint32Array(2);if(window.crypto?.getRandomValues)crypto.getRandomValues(a);else {a[0]=Date.now()>>>0;a[1]=Math.floor(Math.random()*1e9);}return 'free-'+Array.from(a,n=>n.toString(36)).join('-');};
const emptyProfile=()=>({best:0,finished:0,cleared:0,endings:[],last:null,daily:null,streak:null});
const isDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d),dayBefore=d=>new Date(Date.parse(d+'T00:00:00Z')-864e5).toISOString().slice(0,10);
const score=n=>Number.isInteger(n)&&n>=0&&n<=100000;
let comparison=null;
let note={attempt:'',best:false,ending:false},run=null,profile=emptyProfile(),mode='daily',seed=seedDay(),role=E.roles[0].id,attempt='',recorded='',pending=null,shared=null,storageOK=true,shareData=null,celebrated='';
function profileValid(p){if(!p||!Number.isInteger(p.best)||p.best<0||p.best>100000||!Number.isInteger(p.finished)||p.finished<0||p.finished>1000000||!Number.isInteger(p.cleared)||p.cleared<0||p.cleared>p.finished||!Array.isArray(p.endings)||p.endings.length>30||p.endings.some(x=>typeof x!=='string'||!x.length||x.length>64))return emptyProfile();return{best:p.best,finished:p.finished,cleared:p.cleared,endings:[...new Set(p.endings)],last:p.last&&typeof p.last.title==='string'&&p.last.title.length<80&&Number.isInteger(p.last.score)&&p.last.score>=0&&p.last.score<=100000?{title:p.last.title,score:p.last.score}:null,daily:p.daily&&isDay(p.daily.date)&&score(p.daily.best)?{date:p.daily.date,best:p.daily.best}:null,streak:p.streak&&isDay(p.streak.last)&&score(p.streak.count)&&p.streak.count>0?{last:p.streak.last,count:p.streak.count}:null};}
const activeStreak=()=>{const t=day();return profile.streak&&(profile.streak.last===t||profile.streak.last===dayBefore(t))?profile.streak.count:0;};
function status(s){$('exp-status').textContent=s;}
function storageWarning(s){$('exp-storage-warning').hidden=false;$('exp-storage-warning').textContent=s;}
try {
 const raw=localStorage.getItem(KEY);
 if (raw) {
  if (raw.length>180000) throw Error('存档过大');
  const data=JSON.parse(raw);
  if (data.kind!=='earth-online-expedition'||data.version!==2) throw Error('版本不兼容');
  if (data.run) {
   run=E.validateRestore(data.run);
   if (!run) throw Error('旅程记录不完整');
   seed=run.seed;
   role=run.role;
  }
  profile=profileValid(data.profile);
  mode=['daily','free','shared'].includes(data.mode)?data.mode:'free';
  attempt=typeof data.attempt==='string'&&data.attempt.length>0&&data.attempt.length<100?data.attempt:freshSeed();
  recorded=run?.phase==='ending'?attempt:'';
  comparison=recap.receiptFor(data.comparison,run,attempt);
 }
} catch {
 run=null;
 storageOK=false;
 storageWarning('原远征存档无法读取，尚未覆盖。你可以导入备份或开始新远征；经典剧情与典籍记录不受影响。');
}
function save(){try{localStorage.setItem(KEY,JSON.stringify({kind:'earth-online-expedition',version:2,run,profile,mode,attempt,recorded,comparison:recap.receiptFor(comparison,run,attempt)}));storageOK=true;$('exp-storage-warning').hidden=true;}catch(e){storageOK=false;storageWarning('浏览器暂时无法保存。此页仍可游玩，请在关闭前使用“导出续局”。');}}
const endInfo=s=>{const e=s.ending;return typeof e==='object'&&e?{id:e.id||e.title,title:e.title||s.title,description:e.description||e.subtitle||e.desc||''}:{id:String(e||s.title),title:s.title||String(e),description:s.description||''};};
function finalize(){if(!run||run.phase!=='ending'||recorded===attempt)return;const s=E.summarize(run),ending=endInfo(s),today=day();note={attempt,best:profile.finished>0&&s.score>profile.best,ending:!profile.endings.includes(ending.id)};if(run.seed==='day-'+today){profile.daily={date:today,best:Math.max(profile.daily?.date===today?profile.daily.best:0,s.score)};if(profile.streak?.last!==today)profile.streak={last:today,count:profile.streak?.last===dayBefore(today)?Math.min(100000,profile.streak.count+1):1};}profile.best=Math.max(profile.best,s.score);profile.finished=Math.min(1000000,profile.finished+1);if(s.completed)profile.cleared=Math.min(profile.finished,profile.cleared+1);if(!profile.endings.includes(ending.id)&&profile.endings.length<30)profile.endings.push(ending.id);profile.last={title:ending.title,score:s.score};comparison=recap.recordFinish(run,attempt,s.score);recorded=attempt;save();}
function renderLedger(){
 $('exp-best').textContent=profile.finished?String(profile.best):'—';const known=E.endings.filter(e=>profile.endings.includes(e.id)).length;$('exp-ending-count').textContent=known+' / '+E.endings.length;
 $('exp-endings').replaceChildren(...E.endings.map(e=>{const found=profile.endings.includes(e.id),n=node('span','exp-ending-chip'+(found?' found':''),found?e.title:'未遇见');n.setAttribute('role','listitem');n.title=found?(e.success?'走完十二站的归途':'中途归营的归途'):'还没有走到这个结局';return n;}));
 const today=day(),streak=activeStreak(),done=profile.daily?.date===today;$('exp-daily-record').textContent=(done?'今日山河已走过 · 最佳 '+profile.daily.best+' 分':'今日山河尚未挑战')+(streak>1?' · 连续 '+streak+' 天':'');
 const milestones=[['初次远行',profile.finished>0],['十二站归来',profile.cleared>0],['三种归途',profile.endings.length>=3],['五次归营',profile.finished>=5]];
 $('exp-milestones').replaceChildren(...milestones.map(([t,yes])=>{const n=node('span','exp-milestone'+(yes?' earned':''),(yes?'✦ ':'◇ ')+t);n.title=yes?'已达成':'尚未达成';return n;}));
 $('exp-last-run').textContent=profile.last?profile.last.title+' · '+profile.last.score+' 分（本机记录）':'还没有足迹。第一步，就从今天开始。';
 const logs=run?.history||[];$('exp-recent-log').replaceChildren(...logs.slice(-3).map((h,i)=>node('p','',String(logs.length-Math.min(3,logs.length)+i+1).padStart(2,'0')+' / '+(h.title||h.eventTitle||'山河一站')+' · '+(h.label||h.choiceLabel||''))));
}
function renderSetup(){
 $('exp-mode-label').textContent=mode==='daily'?'每日同图挑战':mode==='shared'?'来自朋友的山河邀约':'自由远征 · 新的山河';
 $('exp-roles').replaceChildren(...E.roles.map(r=>{const b=button('','exp-card',()=>{role=r.id;renderSetup();$('exp-roles').querySelector('[data-role="'+role+'"]').focus();});b.dataset.role=r.id;b.setAttribute('aria-pressed',String(role===r.id));b.append(node('span','exp-card-icon',glyphs[r.id]||'行'),node('strong','',r.name),node('small','',r.description),node('em','',Object.keys(names).map(k=>names[k]+' '+r.resources[k]).join(' · ')));if(mode==='shared'){b.disabled=r.id!==role;b.title=r.id!==role?'朋友的挑战固定角色，以保持相同开局':'';}return b;}));
 $('exp-seed-label').textContent=(mode==='daily'?'今日共用种子 / ':'开局种子 / ')+seed;
}
function transition(next){if(!next)return;run=next;if(run.phase!=='ending')save();render(true);}
function reveal(){if($('quest-panel').open)$('quest-panel').close();$('expedition').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
function requestAction(fn){if(run&&run.phase!=='ending'){pending=fn;$('exp-confirm-dialog').showModal();}else fn();}
function setup(nextMode,nextSeed,nextRole){run=null;mode=nextMode;seed=nextSeed;role=nextRole||E.roles[0].id;attempt='';recorded='';save();render(true);reveal();}
function start(){if(run)return;run=E.create({seed,role});attempt=Date.now().toString(36)+'-'+freshSeed();recorded='';save();render(true);status('已启程。先看清路线的旅费和风险，再决定往哪里走。');}
function deltas(delta){const row=node('div','exp-deltas');for(const k of Object.keys(names)){const value=delta?.[k]||0;row.append(node('span',value<0?'negative':'',names[k]+' '+(value>0?'+':'')+value));}return row;}
function title(text,description){const h=node('h3','exp-step-title',text);h.tabIndex=-1;h.id='exp-stage-title';const parts=[h];if(description)parts.push(node('p','exp-subtitle',description));return parts;}
function stationNumber(current) {
 return ['route','event'].includes(current.phase) ? Math.min(current.turn + 1, E.TOTAL_TURNS) : current.turn;
}
function renderHomeActions() {
 const resume=$('exp-resume'), active=Boolean(run && run.phase !== 'ending');
 resume.hidden=!active;
 if (active) resume.textContent='继续上次远征 · 第 ' + stationNumber(run) + ' 站 →';
 for (const link of manualLinks) setReadingDestination(link,'earth-online-manual.html','#library');
}
function resumeRun() {
 if (!run || run.phase === 'ending') return;
 if ($('quest-panel').open) $('quest-panel').close();
 const heading=$('exp-stage-title');
 heading?.focus({preventScroll:true});
 heading?.scrollIntoView({block:'center',behavior:'instant'});
}
function resourceView(){
 const visibleTurn=stationNumber(run);
 $('exp-run-name').textContent=(mode==='daily'?'每日挑战':mode==='shared'?'同图挑战':'自由远征')+' / '+E.roles.find(r=>r.id===run.role).name+' / '+visibleTurn+' · 12';
 $('exp-track').replaceChildren(...Array.from({length:12},(_,i)=>{const s=node('span',i<run.turn?'done':i===run.turn?'active':'');s.title='第 '+(i+1)+' 站';return s;}));
 $('exp-resources').replaceChildren(...Object.keys(names).map(k=>{const n=node('div','exp-meter'+(run.resources[k]<=25?' danger':'')),head=node('div','exp-meter-head');head.append(node('span','',names[k]),node('strong','',run.resources[k]));const bar=node('div','exp-meter-bar'),fill=node('i');bar.setAttribute('role','meter');bar.setAttribute('aria-label',names[k]);bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.setAttribute('aria-valuenow',String(run.resources[k]));fill.style.width=run.resources[k]+'%';bar.append(fill);n.append(head,bar);return n;}));
 $('exp-relic-strip').replaceChildren(...run.relics.map(id=>{const r=E.relics.find(r=>r.id===id),n=button('◇ '+(r?.name||id),'exp-relic-pill',()=>status((r?.name||id)+'：'+(r?.description||'')));n.title=r?.description||'';n.setAttribute('aria-label',(r?.name||id)+'：'+(r?.description||''));return n;}));
}
function setReadingDestination(link,path,fragment='') {
 link.href=path+'?from=expedition'+(storageOK?'':'&gameTab=kept')+fragment;
 if (storageOK) { link.removeAttribute('target'); link.removeAttribute('rel'); link.removeAttribute('title'); }
 else { link.target='_blank'; link.rel='noopener'; link.title='另开标签页，保留此页远征进度'; }
}
function reading(bookId,book) {
 if (!window.EARTH_GAME_CHAPTERS.some(chapter=>chapter.id===bookId)) return node('span');
 const link=node('a','exp-reading','这一站的灵感 / '+(book||'翻开对应原典')+(storageOK?' →':' ↗'));
 setReadingDestination(link,'html/'+bookId+'.html');
 return link;
}
function routeView(){const stage=$('exp-stage');stage.append(...title('第 '+(run.turn+1)+' 站 · 往哪里走？','旅费在本次行动结算时扣除。风险越高，机遇和消耗也越大。'));const cards=node('div','exp-cards');E.getRoutes(run).forEach((r,i)=>{const b=button('','exp-card',()=>{if(run?.phase==='route')transition(E.chooseRoute(run,r.id));});b.dataset.route=r.id;b.append(node('span','exp-card-icon',['径','渡','峰'][i]),node('strong','',r.title),node('small','',r.eventTitle+' · '+r.book),node('em','',['低','中','高'][r.risk]+'风险 · '+(r.insightBonus?('见识 +'+r.insightBonus):'稳步前行')),deltas(Object.fromEntries(Object.keys(names).map(k=>[k,-Math.abs(r.cost?.[k]||0)]))));cards.append(b);});stage.append(cards);}
function eventView(){const e=E.getEvent(run),stage=$('exp-stage');stage.append(...title(e.title,(e.book||'原典主题')+' / '+(e.route?.title||'')),node('p','exp-event-body',e.body));const options=node('div','exp-options');options.setAttribute('role','group');options.setAttribute('aria-labelledby','exp-stage-title');e.options.forEach((o,i)=>{const b=button('','exp-option',()=>{if(run?.phase==='event'){transition(E.chooseOption(run,i));const change=run.lastOutcome;status('选择已记录。'+Object.keys(names).map(k=>names[k]+(change.delta[k]>=0?'增加':'减少')+Math.abs(change.delta[k])).join('，')+'。');}});b.dataset.option=String(i);const copy=node('div','exp-option-copy');const preview=deltas(o.delta);preview.append(node('span','','见识 +'+o.insight));if(Object.keys(names).some(k=>run.resources[k]+o.delta[k]<=0)){preview.append(node('span','negative exp-fatal','⚠ 资源将归零 · 就此归营'));b.classList.add('exp-option-fatal');}copy.append(node('strong','',o.label),preview);b.append(node('span','exp-option-letter','ABC'[i]),copy);options.append(b);});stage.append(window.EarthExpeditionLedger.view(run),options,reading(e.bookId,e.book));}
function feedbackView(){const o=run.lastOutcome,stage=$('exp-stage');stage.append(...title('第 '+run.turn+' 站 · 留下的回声'));const box=node('div','exp-feedback');box.append(node('h4','',o.title),node('p','',o.label),node('p','',o.feedback),deltas(o.delta),node('p','', '见识 +'+o.insight));stage.append(box,window.EarthExpeditionLedger.view(run,o.choice),button(run.turn===12||Object.values(run.resources).some(v=>v<=0)?'查看这次归途 →':run.turn===4||run.turn===8?'挑选一枚书印 →':'走向下一站 →','primary',()=>{if(run?.phase==='feedback')transition(E.advance(run));}),reading(o.bookId,''));}
function relicView(){const stage=$('exp-stage');stage.append(...title('山河赠礼 · 选一枚书印。','不同书印会改变后续行动的资源收支。看清效果，再组成你的流派。'));const cards=node('div','exp-cards');E.getRelicChoices(run).forEach(r=>{const b=button('','exp-card',()=>{if(run?.phase==='relic'){transition(E.chooseRelic(run,r.id));status('已收下「'+r.name+'」。效果将用于接下来的选择。');}});b.dataset.relic=r.id;b.append(node('span','exp-card-icon',r.icon||r.name.charAt(0)),node('strong','',r.name),node('small','',r.description),node('em','','收下此印 →'));cards.append(b);});stage.append(cards);}
function endingView() {
 const summary=E.summarize(run), ending=endInfo(summary), box=node('div','exp-ending');
 box.append(node('div','exp-ending-icon',summary.completed?'归':'歇'),
  ...title(ending.title,ending.description),node('strong','exp-score',summary.score),
  node('p','','旅程分 / '+run.turn+' 站 · '+run.insight+' 点见识 · '+run.relics.length+' 枚书印'),
  recap.comparisonPanel(run,attempt,summary.score,comparison));
 if (note.attempt===attempt && (note.best||note.ending)) {
  const milestones=[note.best?'✦ 本机新纪录':'',note.ending?'✦ 新结局 · 已遇见 '+profile.endings.length+' / '+E.endings.length:''];
  box.append(node('p','exp-record-note',milestones.filter(Boolean).join('　')));
 }
 const actions=node('div','exp-result-actions');
 actions.append(button('生成我的山河战报 ↗','primary',openShare),
  button('回放并练习','outline',()=>replay.open(window.EarthExpeditionReplay.encode(run))),
  button('同一开局，再走一遍','outline',()=>{seed=run.seed;role=run.role;run=null;start();}),
  button('换一张山河图','outline',()=>setup('free',freshSeed(),role)));
 box.append(actions);
 const parts=summary.scoreBreakdown;
 if (parts) box.append(node('p','exp-score-detail','见识 '+parts.insight+' + 行程 '+parts.journey+' + 储备 '+parts.reserves+' + 书印 '+parts.relics+' + 通关 '+parts.completion));
 box.append(recap.stationReview(run));
 $('exp-stage').append(box);
 if (summary.completed && celebrated!==attempt) {
  celebrated=attempt;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && typeof window.confetti==='function') {
   window.confetti({particleCount:65,spread:55,origin:{y:.7},colors:['#dfbf7a','#9adcc9','#dca57a'],disableForReducedMotion:true});
  }
 }
}
function render(focus=false){finalize();renderHomeActions();$('exp-setup').hidden=!!run;$('exp-play').hidden=!run;$('exp-day').textContent=day();renderLedger();if(!run){renderSetup();if(focus)$('exp-role-heading').focus({preventScroll:true});return;}resourceView();$('exp-stage').replaceChildren();({route:routeView,event:eventView,feedback:feedbackView,relic:relicView,ending:endingView}[run.phase])();const hint={route:'键盘：按 1 / 2 / 3 选路线',event:'键盘：按 1 / 2 / 3 或 A / B / C 做取舍',relic:'键盘：按 1 / 2 / 3 收下书印',feedback:'键盘：按 Enter 继续'}[run.phase];if(hint)$('exp-stage').append(node('p','exp-key-hint',hint));if(focus)$('exp-stage-title')?.focus({preventScroll:true});}
function download(blob,name){const a=node('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function exportRun(){if(!run)return;download(new Blob([JSON.stringify({kind:'earth-online-expedition-run',version:2,run},null,2)],{type:'application/json'}),'earth-online-expedition-save.json');status('远征续局文件已生成。经典剧情和阅读记录有各自的导出入口。');}
function encodeChallenge(s){return L.compressToEncodedURIComponent(JSON.stringify({v:2,seed:s.seed,role:s.role}));}
function decodeChallenge(code){if(typeof code!=='string'||code.length<5||code.length>320||!/^[A-Za-z0-9+$-]+$/.test(code))throw Error('挑战口令格式不正确。');const raw=L.decompressFromEncodedURIComponent(code);if(!raw||raw.length>200)throw Error('挑战口令无法读取。');const p=JSON.parse(raw);if(Object.keys(p).sort().join(',')!=='role,seed,v'||p.v!==2||typeof p.seed!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(p.seed)||!E.roles.some(r=>r.id===p.role))throw Error('挑战开局无效或版本不兼容。');return{seed:p.seed,role:p.role};}
function readChallenge(value){const trimmed=String(value).trim();const code=trimmed.includes('#run=')?trimmed.split('#run=')[1]:trimmed;return decodeChallenge(code);}
function offerChallenge(data){shared=data;$('exp-shared-banner').hidden=false;$('exp-shared-text').textContent='开局 '+data.seed+' · '+E.roles.find(r=>r.id===data.role).name+'。相同角色与山河，走出你自己的结局。';}
function publicGameURL() {
 const hosted=['http:','https:'].includes(location.protocol)&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 return hosted?new URL(location.pathname,location.origin):new URL('https://39.107.91.13/earth-online/earth-online-game.html');
}
function challengeURL(code,kind='run'){const base=publicGameURL();base.hash=kind+'='+code;return base.href;}
function wrap(ctx,text,x,y,width,lineHeight){let line='';for(const char of String(text)){if(ctx.measureText(line+char).width>width&&line){ctx.fillText(line,x,y);line=char;y+=lineHeight;}else line+=char;}if(line)ctx.fillText(line,x,y);return y+lineHeight;}
function card(){const c=$('exp-share-canvas'),ctx=c.getContext('2d'),s=E.summarize(run),e=endInfo(s);ctx.fillStyle='#12291e';ctx.fillRect(0,0,900,1200);ctx.strokeStyle='#82936a';ctx.lineWidth=2;ctx.strokeRect(30,30,840,1140);ctx.strokeStyle='#3c5840';for(let i=0;i<6;i++){ctx.beginPath();ctx.arc(700,250,120+i*45,0,Math.PI*2);ctx.stroke();}ctx.fillStyle='#d7bc77';ctx.font='22px sans-serif';ctx.fillText('地球 ONLINE  /  山河远征',70,100);ctx.fillStyle='#a9c8aa';ctx.font='19px sans-serif';ctx.fillText('同一开局，走自己的结局。',70,143);ctx.fillStyle='#f1e7c6';ctx.font='52px "Microsoft YaHei",sans-serif';wrap(ctx,e.title,70,245,750,66);ctx.fillStyle='#e5c783';ctx.font='150px Georgia,serif';ctx.fillText(String(s.score),65,455);ctx.fillStyle='#bcd1b4';ctx.font='24px sans-serif';ctx.fillText('旅程分 · '+run.turn+' / 12 站',75,500);ctx.fillText(E.roles.find(r=>r.id===run.role).name+' / '+run.insight+' 点见识',75,542);let y=625;ctx.font='23px sans-serif';for(const k of Object.keys(names)){ctx.fillStyle='#c6d7b9';ctx.fillText(names[k],75,y);ctx.fillStyle='#3d5940';ctx.fillRect(185,y-18,470,12);ctx.fillStyle='#a1cfa8';ctx.fillRect(185,y-18,4.7*run.resources[k],12);ctx.fillStyle='#eddfaf';ctx.fillText(String(run.resources[k]),700,y);y+=53;}ctx.font='24px "Microsoft YaHei",sans-serif';ctx.fillStyle='#dcc78f';y=wrap(ctx,run.relics.map(id=>E.relics.find(r=>r.id===id)?.name||id).join(' / '),75,825,750,36);ctx.font='17px sans-serif';ctx.fillStyle='#a8bea0';ctx.fillText('同图口令 · 在游戏中粘贴即可接力',75,935);ctx.font='16px monospace';wrap(ctx,shareData.code,75,972,750,25);ctx.font='18px sans-serif';ctx.fillStyle='#d3c398';ctx.fillText('EARTH ONLINE / 原创游戏 · 本机战报',75,1120);}
function openShare(){if(!run||run.phase!=='ending')return;const code=encodeChallenge(run);const sum=E.summarize(run);shareData={code,seed:run.seed,url:challengeURL(code),text:'我在「山河远征」走出了「'+endInfo(sum).title+'」，'+sum.score+' 分。同一开局，你能走多远？'};$('exp-native-share').hidden=typeof navigator.share!=='function';$('exp-share-link').value=shareData.url;$('exp-replay-link').value=challengeURL(window.EarthExpeditionReplay.encode(run),'replay');$('exp-share-status').textContent='';$('exp-download-card').disabled=false;card();$('exp-share-dialog').showModal();}
async function downloadShareCard() {
 const report=shareData, control=$('exp-download-card'), message=$('exp-share-status');
 if (!report || control.disabled || !$('exp-share-dialog').open) return;
 control.disabled=true;
 message.textContent='正在生成战报图片…';
 let result;
 try {
  const blob=await new Promise(resolve=>$('exp-share-canvas').toBlob(resolve,'image/png'));
  if (!blob) throw Error('PNG encoding failed');
  download(blob,'earth-online-'+report.seed+'-report.png');
  result='PNG 战报已生成。你可以自行发送给朋友。';
 } catch {
  result='战报图片生成失败，请重试或复制挑战链接。';
 }
 if (report===shareData) {
  control.disabled=false;
  if ($('exp-share-dialog').open) message.textContent=result;
 }
}
window.EarthExpeditionShare=Object.freeze({encode:encodeChallenge,decode:decodeChallenge});
const replay=window.EarthExpeditionReplay.mount((seed,role)=>requestAction(()=>setup('shared',seed,role)),new URL('./',publicGameURL()));
const inputWrap=node('details','exp-code-entry'), inputLabel=node('label','','朋友的口令或分享链接'), codeInput=node('input');
codeInput.id='exp-code-input';
codeInput.maxLength=1200;
codeInput.placeholder='粘贴同图挑战或逐站回放';
codeInput.autocomplete='off';
inputLabel.htmlFor=codeInput.id;
function acceptCode(){
 const value=codeInput.value.trim(), fragment=value.includes('#')?value.slice(value.indexOf('#')+1):value;
 if(fragment.startsWith('replay=')||fragment.startsWith('R1.')){
  replay.open(fragment.replace(/^replay=/,''));
  return;
 }
 try{
  offerChallenge(readChallenge(value));
  status('已读到邀约，点击“用这个开局挑战”即可出发。');
  $('exp-accept-shared').focus();
 }catch(e){status('没有读取到有效挑战：'+(e instanceof SyntaxError?'口令内容无效。':e.message));}
}
inputWrap.append(node('summary','','打开朋友的挑战或回放'),inputLabel,codeInput,button('读取邀约','outline',acceptCode));
codeInput.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();acceptCode();}});
$('exp-board').insertBefore(inputWrap,$('exp-board').querySelector('.exp-board-foot'));
 $('exp-resume').addEventListener('click',resumeRun);
 $('exp-daily-start').addEventListener('click',()=>{if(run&&mode==='daily'&&run.seed===seedDay()&&run.phase!=='ending'){reveal();status('已回到你尚未完成的今日远征。');}else requestAction(()=>setup('daily',seedDay()));});
 $('exp-free-start').addEventListener('click',()=>requestAction(()=>setup('free',freshSeed())));
 $('exp-begin').addEventListener('click',start);$('exp-export').addEventListener('click',exportRun);$('exp-new').addEventListener('click',()=>requestAction(()=>setup('free',freshSeed())));
 $('exp-cancel-new').addEventListener('click',()=>{pending=null;$('exp-confirm-dialog').close();});$('exp-confirm-new').addEventListener('click',()=>{const fn=pending;pending=null;$('exp-confirm-dialog').close();fn?.();});$('exp-confirm-dialog').addEventListener('cancel',()=>{pending=null;});
 $('exp-rules-open').addEventListener('click',()=>$('exp-rules-dialog').showModal());$('exp-rules-close').addEventListener('click',()=>$('exp-rules-dialog').close());$('exp-score-formula').textContent=E.scoreFormula||'具体得分会在本局结算时展示。';
 $('exp-share-close').addEventListener('click',()=>$('exp-share-dialog').close());
 $('exp-download-card').addEventListener('click',downloadShareCard);
 function copyShareLink(controlId,fieldId,success){
  $(controlId).addEventListener('click',async()=>{
   const field=$(fieldId);
   try{await navigator.clipboard.writeText(field.value);$('exp-share-status').textContent=success;}
   catch{field.focus();field.select();$('exp-share-status').textContent='请复制已选中的链接，再发送给朋友。';}
  });
 }
 copyShareLink('exp-copy-link','exp-share-link','同图挑战链接已复制。');
 copyShareLink('exp-copy-replay','exp-replay-link','逐站回放链接已复制。');
 $('exp-native-share').addEventListener('click',async()=>{if(!shareData)return;try{await navigator.share({title:'地球 Online · 山河远征',text:shareData.text,url:shareData.url});$('exp-share-status').textContent='已交给系统分享。';}catch(e){if(e?.name!=='AbortError')$('exp-share-status').textContent='系统分享未完成，请复制挑战链接。';}});
 document.addEventListener('keydown',e=>{
  if(!run||e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]'))return;
  const t=e.target instanceof Element?e.target:null;if(t?.closest('input,textarea,select,[contenteditable="true"],.exp-action-ledger') || $('exp-action-ledger')?.open)return;
  const stage=$('exp-stage'),box=stage.getBoundingClientRect();if(box.bottom<0||box.top>innerHeight)return;
  const key=e.key.toLowerCase(),index={'1':0,'2':1,'3':2,a:0,b:1,c:2}[key];
  if(index!==undefined&&['route','event','relic'].includes(run.phase)&&(run.phase==='event'||/[123]/.test(key))){const b=stage.querySelectorAll('[data-route],[data-option],[data-relic]')[index];if(b){e.preventDefault();b.click();}}
  else if(key==='enter'&&run.phase==='feedback'&&!t?.closest('button,a,summary,label')){e.preventDefault();stage.querySelector(':scope > .primary')?.click();}
 });
 $('exp-accept-shared').addEventListener('click',()=>{if(shared)requestAction(()=>{setup('shared',shared.seed,shared.role);$('exp-shared-banner').hidden=true;});});
 $('exp-import').addEventListener('change',async event=>{const f=event.target.files?.[0];if(!f)return;try{if(f.size>150000)throw Error('文件过大。');const raw=JSON.parse(await f.text());if(raw.kind!=='earth-online-expedition-run'||raw.version!==2)throw Error('请选择远征导出的续局文件。');const incoming=E.validateRestore(raw.run);if(!incoming)throw Error('记录不完整或规则版本不兼容。');requestAction(()=>{run=incoming;seed=run.seed;role=run.role;mode=seed.startsWith('day-')?'daily':'free';attempt=Date.now().toString(36)+'-import';recorded=run.phase==='ending'?attempt:'';save();render(true);$('exp-import-status').textContent='续局已导入；本机最佳成绩和经典剧情记录保留。';reveal();});}catch(e){$('exp-import-status').textContent='未导入：'+(e instanceof SyntaxError?'JSON 格式无效。':e.message)+' 当前旅程保持不变。';}finally{event.target.value='';}});
 function readHashChallenge(){
  if(location.hash.startsWith('#replay=')){
   shared=null;
   $('exp-shared-banner').hidden=true;
   replay.open(location.hash.slice(8));
   return;
  }
  replay.close();
  if(!location.hash.startsWith('#run='))return;try{const data=decodeChallenge(location.hash.slice(5));if(mode==='shared'&&run?.seed===data.seed&&run?.role===data.role){$('exp-shared-banner').hidden=true;return;}offerChallenge(data);status('收到同图挑战，确认后再开始。');}catch(e){shared=null;$('exp-shared-banner').hidden=true;status('链接里的挑战口令无效；你的原旅程保持不变。');}}
 render();readHashChallenge();window.addEventListener('hashchange',readHashChallenge);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)$('exp-day').textContent=day();});
})();
