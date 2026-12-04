/* A read-only account of one expedition choice, shared by live and practice runs. */
(() => {
  'use strict';
  const engine = window.EarthExpedition;
  const metrics = {stamina:'体力', supply:'补给', trust:'声望', insight:'见识'};
  const signed = amount => amount > 0 ? '+' + amount : String(amount);

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function metricRows(key, metric) {
    const group = element('tbody');
    group.dataset.ledgerMetric = key;
    const totals = element('tr');
    const name = element('th', metrics[key]);
    name.scope = 'row';
    totals.append(name);
    for (const field of ['before', 'delta', 'after']) {
      const value = metric[field];
      const cell = element('td', field === 'delta' ? signed(value) : value);
      cell.dataset[field] = String(value);
      if (field === 'delta') cell.className = value < 0 ? 'ledger-loss' : value > 0 ? 'ledger-gain' : '';
      totals.append(cell);
    }
    const sources = element('tr');
    const detail = element('td');
    detail.colSpan = 4;
    detail.className = 'ledger-sources';
    if (metric.parts.length) {
      const list = element('ul');
      list.setAttribute('aria-label', metrics[key] + '变动来源');
      for (const part of metric.parts) {
        const item = element('li', part.label + ' ');
        item.dataset.source = part.source;
        const amount = element('span', signed(part.amount));
        amount.dataset.amount = String(part.amount);
        item.append(amount);
        list.append(item);
      }
      detail.append(list);
    } else {
      detail.textContent = '本项无收支';
    }
    sources.append(detail);
    group.append(totals, sources);
    return group;
  }

  function account(index, state) {
    const report = engine.explainOption(state, index);
    const table = element('table');
    table.setAttribute('aria-label', report.label + '的行动账本');
    const header = table.createTHead().insertRow();
    for (const title of ['项目', '行动前', '变化', '行动后']) {
      const cell = element('th', title);
      cell.scope = 'col';
      header.append(cell);
    }
    for (const key of Object.keys(metrics)) table.append(metricRows(key, report.metrics[key]));
    return table;
  }

  function view(run, selectedIndex = null, prefix = 'exp') {
    const panel = element('details');
    panel.className = 'exp-action-ledger';
    panel.id = prefix + '-action-ledger';
    panel.append(element('summary', '行动账本'));
    // Reconstruct a finished station only when the player actually opens it.
    panel.addEventListener('toggle', function populate() {
      if (!panel.open) return;
      panel.removeEventListener('toggle', populate);
      const state = run.phase === 'feedback' ? engine.decisionAt(run, run.turn) : run;
      const choices = engine.getEvent(state).options;
      const body = element('div');
      body.className = 'ledger-body';
      const index = selectedIndex ?? 0;
      let table = account(index, state);
      if (selectedIndex === null) {
        const label = element('label', '预览行动');
        const select = element('select');
        select.id = prefix + '-ledger-option';
        label.htmlFor = select.id;
        choices.forEach((choice, i) => select.add(new Option('ABC'[i] + ' · ' + choice.label, String(i))));
        select.addEventListener('change', () => {
          const next = account(Number(select.value), state);
          table.replaceWith(next);
          table = next;
        });
        body.append(label, select, element('p', '切换可预览收支。选定后，按下对应行动按钮执行。'));
      } else {
        const choice = element('p', '已选 ' + 'ABC'[index] + ' · ' + choices[index].label);
        choice.dataset.ledgerChoice = String(index);
        body.append(choice);
      }
      body.append(table);
      panel.append(body);
    });
    return panel;
  }
  window.EarthExpeditionLedger = Object.freeze({view});
})();
