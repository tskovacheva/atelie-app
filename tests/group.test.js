// v1.58.0 — групово действие: „Избери“ в „Изделия“ → „Стъпка за избраните“ →
// декорация + етап (или етап) за всички; серия — една обща стъпка.
const path = require('path');
const H = require('./lib/harness');
const ROOT = process.env.GLINA_ROOT || path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (n, c, info) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n + (info !== undefined ? '\n       ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  console.log('group:');
  const h = await H.start(ROOT);
  try {
    const a = await h.open();
    await a.eval(() => {
      const now = new Date().toISOString(), st = (d, v) => ({ id: uid(), type: 'stage', date: d, note: '', photos: [], data: { stageValue: v } });
      DB.recipes.push({ id: 'gr1', name: 'GR Opal', updatedAt: now, ingredients: [], batches: [{ id: 'gb1', date: '2026-12-01', dry: 50, left: 'full', items: [] }] });
      DB.pieces.push({ id: 'gp1', name: 'GR Чаша', stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.pieces.push({ id: 'gp2', name: 'GR Купа', stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.pieces.push({ id: 'gp3', name: 'GR Вече глазирана', stage: 'glazed', updatedAt: now, events: [st('2026-11-26', 'bisque'), st('2026-11-30', 'glazed')] });
      DB.series.push({ id: 'gs1', name: 'GR Плочки', code: 'GL-2026-960', count: 4, nextUnitNo: 5, stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.pieces.push({ id: 'gm1', name: 'GR Плочка /1', seriesId: 'gs1', qty: 1, units: [1], stage: 'bisque', updatedAt: now, events: [] });
      save(); show('pieces'); PC.view = 'list'; PC.open['gs1'] = true; renderPieces();
    });
    ok('"Избери" button, bar hidden', await a.eval(() => !!document.getElementById('pc-sel-toggle') && document.getElementById('pc-selbar').style.display === 'none'));
    await a.page.click('#pc-sel-toggle');
    ok('select mode: bar shows a hint, step disabled', await a.eval(() => document.getElementById('pc-selbar').style.display === '' && document.getElementById('pc-sel-step').disabled));
    // докосване избира, не отваря
    await a.eval(() => { pcTap('p', 'gp1'); pcTap('p', 'gp2'); pcTap('p', 'gp3'); pcTap('s', 'gs1'); pcTap('p', 'gm1'); });
    const s0 = await a.eval(() => ({ n: document.getElementById('pc-sel-n').textContent, open: document.getElementById('det-piece').classList.contains('on'), sel: document.querySelectorAll('#pieces-grid .sel').length, list: _pcSelList().map(x => x.obj.id) }));
    ok('taps select (5), nothing opens, marks shown', /5 избрани/.test(s0.n) && !s0.open && s0.sel >= 4, s0);
    ok('member whose series is selected is left out (series step reaches it)', s0.list.length === 4 && !s0.list.includes('gm1'), s0.list);
    await a.eval(() => pcTap('p', 'gp3')); // махане
    ok('tap again unselects', await a.eval(() => !PC.sel['p:gp3']));
    await a.eval(() => pcTap('p', 'gp3'));

    await a.page.click('#pc-sel-step');
    const pop = await a.eval(() => { const p = document.getElementById('ev-type-popup'); return { on: p.style.display, fir: p.querySelector('[onclick="openEventMo(\'firing\')"]').style.display, prog: p.querySelector('[onclick="openEventMo(\'progress\')"]').style.display }; });
    ok('popup: only stage and decoration', pop.on === 'flex' && pop.fir === 'none' && pop.prog === 'none', pop);
    await a.eval(() => openEventMo('decoration'));
    const mo = await a.eval(() => ({ t: document.getElementById('mo-event-t').textContent, at: document.getElementById('ev-at-stage').value }));
    ok('title "Нова стъпка за 4 записа"; "На етап" = slowest (bisque)', /4 записа/.test(mo.t) && mo.at === 'bisque', mo);
    await a.page.selectOption('#ev-dec-technique', 'glaze');
    await a.page.selectOption('#ev-dec-material-pick', 'rec:gr1');
    ok('stage ticked Глазирано; batch picker', await a.eval(() => document.getElementById('ev-dec-stage-on').checked && document.getElementById('ev-dec-stage-val').value === 'glazed' && document.querySelector('#ev-dec-batches select').value === 'gb1'));
    await a.eval(() => { document.getElementById('ev-date').value = '2026-12-02'; document.getElementById('ev-dec-application').value = 'dip'; });
    await a.page.click('#mo-event .btn.bp');
    const r = await a.eval(() => {
      const g = id => DB.pieces.find(x => x.id === id), dec = o => o.events.filter(e => e.type === 'decoration'), stg = o => o.events.filter(e => e.type === 'stage' && e.date === '2026-12-02');
      const se = findSeries('gs1');
      return { p1: [dec(g('gp1')).length, stg(g('gp1')).length, g('gp1').stage], p2: [dec(g('gp2')).length, stg(g('gp2')).length, g('gp2').stage], p3: [dec(g('gp3')).length, stg(g('gp3')).length, g('gp3').stage], se: [dec(se).length, stg(se).length, se.stage], m: [dec(g('gm1')).length, g('gm1').stage],
        ids: new Set([g('gp1'), g('gp2'), g('gp3'), se].map(o => dec(o)[0].id)).size, b: dec(g('gp2'))[0].data.batches, mode: PC.sel, bar: document.getElementById('pc-selbar').style.display };
    });
    ok('each piece: decoration + stage → Глазирано', JSON.stringify(r.p1) === '[1,1,"glazed"]' && JSON.stringify(r.p2) === '[1,1,"glazed"]', r);
    ok('already glazed: decoration, no extra stage step', JSON.stringify(r.p3) === '[1,0,"glazed"]', r.p3);
    ok('series: one shared step; split member follows without its own copy', JSON.stringify(r.se) === '[1,1,"glazed"]' && r.m[0] === 0 && r.m[1] === 'glazed', r);
    ok('own ids per record; batch kept', r.ids === 4 && r.b && r.b.gr1 === 'gb1', r);
    ok('selection mode ends after save', r.mode === null && r.bar === 'none', r);
    ok('recipe batch "за 4 изделия"', await a.eval(() => _batchUses('gr1', 'gb1').length === 4));

    // етап за групата; отказ връща нормалното поведение
    await a.eval(() => { pcSelMode(true); pcTap('p', 'gp1'); pcTap('p', 'gp2'); });
    await a.page.click('#pc-sel-step');
    await a.eval(() => openEventMo('stage'));
    await a.eval(() => { document.getElementById('ev-stage-value').value = 'fired'; document.getElementById('ev-date').value = '2026-12-05'; });
    await a.page.click('#mo-event .btn.bp');
    ok('group stage step', await a.eval(() => ['gp1', 'gp2'].every(id => DB.pieces.find(x => x.id === id).stage === 'fired')));
    await a.eval(() => { pcSelMode(true); pcTap('p', 'gp1'); pcSelStep(); closeEvTypePopup(); });
    const cancel = await a.eval(() => { const pop = document.getElementById('ev-type-popup'); return { g: _evGroup, fir: pop.querySelector('[onclick="openEventMo(\'firing\')"]').style.display }; });
    ok('cancel popup: group cleared, firing button back', cancel.g === null && cancel.fir === '', cancel);
    await a.eval(() => { pcSelMode(false); pcTap('p', 'gp1'); });
    ok('normal mode: tap opens the piece', await a.eval(() => document.getElementById('det-piece').classList.contains('on') && curPiece === 'gp1'));
    const single = await a.eval(() => { openEventMo('decoration'); return document.getElementById('mo-event-t').textContent; });
    ok('single step after group is a normal step', single === 'Нова стъпка', single);
    await a.eval(() => closeMo('mo-event'));

    const en = await a.eval(() => { pickLanguage('en'); show('pieces'); pcSelMode(true); pcTap('p', 'gp2'); const t = document.getElementById('pc-selbar').textContent + '|' + document.getElementById('pc-sel-toggle').textContent; pcSelMode(false); return t; });
    ok('English', /1 selected/.test(en) && /Step for the selected/.test(en) && /Select/.test(en), en);
    ok('no page errors', !a.log.errors.length, a.log.errors);
  } finally { await h.stop(); }
  console.log(failed ? `=== FAIL ${failed} (${passed} ok) ===` : `=== OK (${passed}) ===`);
  process.exit(failed ? 1 : 0);
})();
