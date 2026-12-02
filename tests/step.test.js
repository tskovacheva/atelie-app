// v1.57.0 — „Декорация“ с „Отбележи и етап“ (две стъпки с едно записване) и
// партида на рецептата в стъпката.
const path = require('path');
const H = require('./lib/harness');
const ROOT = process.env.GLINA_ROOT || path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (n, c, info) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n + (info !== undefined ? '\n       ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  console.log('step:');
  const h = await H.start(ROOT);
  try {
    const a = await h.open();
    await a.eval(() => {
      const now = new Date().toISOString(), st = (d, v) => ({ id: uid(), type: 'stage', date: d, note: '', photos: [], data: { stageValue: v } });
      DB.recipes.push({ id: 'sr1', name: 'ST Opal', updatedAt: now, ingredients: [], batches: [
        { id: 'b-old', date: '2026-11-20', dry: 100, left: 'empty', items: [] },
        { id: 'b-new', date: '2026-12-01', dry: 29.1, left: 'full', items: [] }] });
      DB.recipes.push({ id: 'sr2', name: 'ST No batches', updatedAt: now, ingredients: [] });
      DB.pieces.push({ id: 'sp1', name: 'ST Чаша', stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.series.push({ id: 'ss1', name: 'ST Купички', code: 'GL-2026-950', count: 3, nextUnitNo: 4, stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.pieces.push({ id: 'sm1', name: 'ST Купичка /1', seriesId: 'ss1', qty: 1, units: [1], stage: 'bisque', updatedAt: now, events: [] });
      save(); show('pieces'); openPieceDet('sp1'); openEventMo('decoration');
    });
    let f = await a.eval(() => ({ wrap: document.getElementById('ev-dec-stage-wrap').style.display, on: document.getElementById('ev-dec-stage-on').checked, at: document.getElementById('ev-at-stage').value }));
    ok('new decoration: stage option shown, off until a technique; "На етап" = current stage', f.wrap === '' && !f.on && f.at === 'bisque', f);
    await a.page.selectOption('#ev-dec-technique', 'glaze');
    f = await a.eval(() => ({ on: document.getElementById('ev-dec-stage-on').checked, v: document.getElementById('ev-dec-stage-val').value }));
    ok('glaze on a bisque piece → "и етап: Глазирано" ticked', f.on && f.v === 'glazed', f);
    await a.page.selectOption('#ev-dec-material-pick', 'rec:sr1');
    f = await a.eval(() => ({ shown: document.getElementById('ev-dec-batches-wrap').style.display, opts: [...document.querySelectorAll('#ev-dec-batches option')].map(o => o.textContent), sel: document.querySelector('#ev-dec-batches select').value }));
    ok('recipe with batches → batch picker, newest live chosen', f.shown === '' && f.sel === 'b-new' && f.opts.length === 3, f);
    await a.page.selectOption('#ev-dec-material-pick', 'rec:sr2');
    ok('recipe without batches adds no picker', await a.eval(() => document.querySelectorAll('#ev-dec-batches select').length === 1));
    await a.eval(() => { document.getElementById('ev-dec-coverage').value = 'inside'; });
    await a.page.click('#mo-event .btn.bp');
    const p1 = await a.eval(() => { const p = DB.pieces.find(x => x.id === 'sp1'); return { n: p.events.length, ev: p.events.slice(-2), stage: p.stage }; });
    ok('one save → decoration + stage, same date (today), stage moved', p1.n === 3 && p1.ev[0].type === 'decoration' && p1.ev[1].type === 'stage' && p1.ev[1].data.stageValue === 'glazed' && p1.ev[0].date && p1.ev[0].date === p1.ev[1].date && p1.stage === 'glazed', p1);
    ok('batch stored only for the recipe that has one', JSON.stringify(p1.ev[0].data.batches) === '{"sr1":"b-new"}', p1.ev[0].data);

    // показване
    const d = await a.eval(() => { openPieceDet('sp1'); return document.getElementById('det-piece').textContent; });
    ok('piece shows the batch next to the recipe', /ST Opal партида 2026-12-01/.test(d), d.slice(0, 1200));
    const rb = await a.eval(() => { show('recipes'); openRecipeDet('sr1'); return document.getElementById('drec-bat').textContent; });
    ok('recipe batches: "за 1 изделие"', /за 1 изделие/.test(rb), rb);
    const bm = await a.eval(() => { openBatchEdit('b-new'); const t = document.getElementById('bt-ded-done').textContent; closeMo('mo-batch'); return t; });
    ok('batch form: "Нанесена на: ST Чаша"', /Нанесена на: ST Чаша/.test(bm), bm);

    // редакция: без „и етап“, партидата се сменя/маха
    await a.eval(() => { show('pieces'); openPieceDet('sp1'); const e = DB.pieces.find(x => x.id === 'sp1').events.find(x => x.type === 'decoration'); openEventMo('decoration', e.id); });
    f = await a.eval(() => ({ wrap: document.getElementById('ev-dec-stage-wrap').style.display, sel: document.querySelector('#ev-dec-batches select').value }));
    ok('edit: no stage option, saved batch preselected', f.wrap === 'none' && f.sel === 'b-new', f);
    await a.eval(() => { const s = document.querySelector('#ev-dec-batches select'); s.value = ''; s.dispatchEvent(new Event('change')); });
    await a.page.click('#mo-event .btn.bp');
    const p2 = await a.eval(() => { const p = DB.pieces.find(x => x.id === 'sp1'); return { n: p.events.length, d: p.events.find(x => x.type === 'decoration').data }; });
    ok('edit: batch removed, no extra stage step', p2.n === 3 && !p2.d.batches && p2.d.coverage === 'inside', p2);

    // друга техника — по подразбиране без етап; потребителят може да го включи
    await a.eval(() => { openPieceDet('sp1'); openEventMo('decoration'); });
    await a.page.selectOption('#ev-dec-technique', 'oxide-wash');
    ok('non-glaze technique: stage off', await a.eval(() => !document.getElementById('ev-dec-stage-on').checked));
    await a.eval(() => closeMo('mo-event'));

    // серия: общата стъпка стига до отделеното парче веднага
    await a.eval(() => { show('pieces'); openSeriesDet('ss1'); openEventMo('decoration'); });
    await a.page.selectOption('#ev-dec-technique', 'glaze');
    await a.page.selectOption('#ev-dec-material-pick', 'rec:sr1');
    await a.page.click('#mo-event .btn.bp');
    const s1 = await a.eval(() => ({ se: findSeries('ss1').stage, m: DB.pieces.find(x => x.id === 'sm1').stage, uses: _batchUses('sr1', 'b-new').map(x => x.name) }));
    ok('series: glazed, split member follows at once, batch used by series', s1.se === 'glazed' && s1.m === 'glazed' && s1.uses.includes('ST Купички'), s1);

    // английски
    const en = await a.eval(() => { pickLanguage('en'); openPieceDet('sp1'); openEventMo('decoration'); const t = document.getElementById('ev-dec-stage-wrap').textContent; closeMo('mo-event'); return t; });
    ok('English: stage option', /Also mark the stage/.test(en) && /Two steps/.test(en), en);
    ok('no page errors', !a.log.errors.length, a.log.errors);
  } finally { await h.stop(); }
  console.log(failed ? `=== FAIL ${failed} (${passed} ok) ===` : `=== OK (${passed}) ===`);
  process.exit(failed ? 1 : 0);
})();
