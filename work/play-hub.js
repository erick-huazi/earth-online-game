// The home directory reads the same validated rounds as each activity.
(() => {
  'use strict';
  const get = id => document.getElementById(id);
  let midnight;

  function show(node, entry, total) {
    const labels = {empty:'未开始', invalid:'记录异常', unavailable:'进度暂不可读'};
    node.dataset.status = entry.status;
    node.textContent = labels[entry.status] ||
      (entry.status === 'finished' ? '已完成 ' : '已答 ') + entry.answered + ' / ' + total + ' 题';
  }
  function refresh() {
    const today = window.EarthDailyCanon.today();
    const date = get('hub-day');
    date.textContent = today + ' · 北京时间';
    show(get('hub-daily-status'), window.EarthDailyCanonPage.progressFor(today), 5);
    show(get('hub-order-status'), window.EarthCanonOrderPage.personalProgress(), 3);
    clearTimeout(midnight);
    midnight = setTimeout(refresh, Math.max(1, Date.parse(today + 'T16:00:00Z') - Date.now() + 25));
  }
  window.addEventListener('storage', event => {
    if (!event.key || event.key === window.EarthCanonOrder.storageKey ||
        event.key === 'earth-online-daily-canon-v1:' + window.EarthDailyCanon.today()) refresh();
  });
  window.addEventListener('hashchange', event => {
    const hub = get('play-hub');
    if (location.hash && location.hash !== '#play-hub') return;
    const previous = new URL(event.oldURL).hash.split('=')[0];
    const entry = Array.from(hub.querySelectorAll('a[aria-haspopup="dialog"]')).find(link => link.hash === previous);
    if (!entry) return;
    // Fragment traversal can focus the directory after the dialog has already
    // restored its opener. Only repair that native focus change on the same page.
    requestAnimationFrame(() => {
      if (location.href !== event.newURL || document.querySelector('dialog[open]')) return;
      if (document.activeElement === hub || document.activeElement === document.body) entry.focus({preventScroll:true});
    });
  });
  document.addEventListener('close', refresh, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
})();
