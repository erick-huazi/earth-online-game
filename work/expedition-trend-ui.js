/* The personal result and a shared replay read the same settled resource history. */
(() => {
  'use strict';
  const resources = {stamina: '体力', supply: '补给', trust: '声望'};

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function signed(value) {
    if (value < 0) return '−' + Math.abs(value);
    return value > 0 ? '+' + value : '0';
  }

  function stationLink(run, turn, onStation) {
    if (!turn) return element('span', '出发');
    const button = element('button', '第 ' + turn + ' 站');
    button.type = 'button';
    button.dataset.trendJump = turn;
    button.setAttribute('aria-label', '查看第 ' + turn + ' 站 · ' + run.history[turn - 1].title);
    button.addEventListener('click', () => onStation(turn));
    return button;
  }

  function milestone(run, name, point, points, onStation) {
    const card = element('div');
    card.dataset.trendMark = name;
    const lowest = name === 'lowest';
    const title = element('dt', lowest ? '最低结余' : '单站最大跌幅');
    const value = element('dd');
    if (point) {
      card.dataset.turn = point.turn;
      value.append(element('strong', lowest ? String(point.value) : signed(point.delta)), stationLink(run, point.turn, onStation));
      const field = lowest ? 'value' : 'delta';
      const tied = points.filter(other => other[field] === point[field]).length;
      if (tied > 1) value.append(element('small', '同值 ' + tied + ' 次，标出首次'));
    } else {
      value.textContent = '全程没有下降';
    }
    card.append(title, value);
    return card;
  }

  function build(run, id, onStation) {
    const details = element('details', undefined, 'exp-trend');
    details.id = id;
    const heading = element('summary', '远征行势图');
    const body = element('div', undefined, 'trend-body');
    const label = element('label', '查看资源');
    const select = element('select');
    select.dataset.trendResource = '';
    select.id = id + '-resource';
    label.htmlFor = select.id;
    for (const [key, name] of Object.entries(resources)) select.add(new Option(name, key));
    const picker = element('div', undefined, 'trend-picker');
    picker.append(label, select);
    const marks = element('dl', undefined, 'trend-marks');
    const table = element('table');
    const caption = table.createCaption();
    const header = table.createTHead().insertRow();
    for (const name of ['站点', '结余 / 100', '较上站']) {
      const cell = element('th', name);
      cell.scope = 'col';
      header.append(cell);
    }
    const rows = table.createTBody();
    let currentTurn = null;
    body.append(picker, marks, table);
    details.append(heading, body);

    function setCurrentTurn(turn) {
      currentTurn = turn;
      rows.querySelector('[aria-current]')?.removeAttribute('aria-current');
      rows.querySelector('[data-turn="' + turn + '"]')?.setAttribute('aria-current', 'step');
    }

    function update() {
      const {points, lowest, largestDrop} = window.EarthExpedition.resourceTrend(run, select.value);
      marks.replaceChildren(milestone(run, 'lowest', lowest, points, onStation), milestone(run, 'largestDrop', largestDrop, points, onStation));
      caption.textContent = resources[select.value] + '逐站结余';
      const fragment = document.createDocumentFragment();
      for (const point of points) {
        const row = element('tr');
        Object.assign(row.dataset, {turn: point.turn, value: point.value, delta: point.delta});
        const station = element('th');
        station.scope = 'row';
        station.append(stationLink(run, point.turn, onStation));
        const balance = element('td');
        const cell = element('div', undefined, 'trend-balance');
        const meter = element('div', undefined, 'trend-track');
        meter.setAttribute('aria-hidden', 'true');
        const fill = element('i');
        fill.style.width = point.value + '%';
        meter.append(fill);
        cell.append(meter, element('span', String(point.value)));
        balance.append(cell);
        const delta = element('td', point.turn ? signed(point.delta) : '—');
        row.append(station, balance, delta);
        fragment.append(row);
      }
      rows.replaceChildren(fragment);
      if (currentTurn !== null) setCurrentTurn(currentTurn);
    }
    select.addEventListener('change', update);
    details.addEventListener('toggle', () => {
      if (details.open && !rows.childElementCount) update();
    });
    return {element: details, setCurrentTurn};
  }

  window.EarthExpeditionTrend = Object.freeze({build});
})();
