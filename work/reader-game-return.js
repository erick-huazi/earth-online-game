function createReaderGameNavigation() {
  const params = new URLSearchParams(location.search);
  const from = params.get('from');
  const mode = ['expedition', 'classic', 'daily-canon', 'canon-practice', 'canon-order', 'play-hub'].includes(from) ? from : '';
  const requestedDay = params.get('day') || '';
  const day = mode === 'daily-canon' && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) ? requestedDay : '';
  const keptGameTab = Boolean(mode && params.get('gameTab') === 'kept');

  function carryTo(url) {
    if (mode) url.searchParams.set('from', mode);
    if (day) url.searchParams.set('day', day);
    if (keptGameTab) url.searchParams.set('gameTab', 'kept');
    return url;
  }

  function mount({notify, keepReadingTab, beforeLeaving}) {
    const link = document.getElementById('reader-game-return');
    if (keptGameTab) {
      const button = document.createElement('button');
      button.id = link.id;
      button.type = 'button';
      button.className = 'return-kept-game';
      button.textContent = '回到游戏标签页';
      link.replaceWith(button);
      button.addEventListener('click', () => {
        if (keepReadingTab?.() || window.earthBookmarkStore?.hasPendingChanges()) {
          notify('请切回原游戏标签页，此页保留着尚未保存的阅读记录。');
          return;
        }
        notify('请切回原游戏标签页，继续刚才的进度。');
        window.close();
      });
      return;
    }
    if (mode === 'daily-canon') {
      const gameURL = new URL(link.href);
      if (day) gameURL.searchParams.set('day', day);
      gameURL.hash = 'daily-canon';
      link.href = gameURL.href;
      link.textContent = '返回每日辨典';
    } else if (mode === 'play-hub') {
      link.hash = 'play-hub';
      link.textContent = '返回我的游程';
    } else if (mode === 'canon-order') {
      link.hash = 'canon-order';
      link.textContent = '返回原典排简';
    } else if (mode === 'canon-practice') {
      link.hash = 'canon-practice';
      link.textContent = '返回错题复习';
    } else if (mode) {
      link.hash = mode === 'expedition' ? 'expedition' : 'classic-story';
      link.textContent = mode === 'expedition' ? '返回本次远征' : '返回经典剧情';
    }
    link.addEventListener('click', () => {
      beforeLeaving?.(link);
      if (window.earthBookmarkStore?.hasPendingChanges()) {
        link.target = '_blank';
        link.rel = 'noopener';
      }
    });
  }
  return {mode, carryTo, mount};
}
