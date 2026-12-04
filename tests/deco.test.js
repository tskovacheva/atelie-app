// v1.56.0 — декорацията като източник: рецептата и материалът виждат изделията от
// стъпките „Декорация“; „Материали и техника“ показва нанесеното; серия, разделена
// докрай, взима етапа от парчетата; „Отвътре/Отвън“; „Планирана глазура“.
const path = require('path');
const H = require('./lib/harness');
const ROOT = process.env.GLINA_ROOT || path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (n, c, info) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n + (info !== undefined ? '\n       ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  console.log('deco:');
  const h = await H.start(ROOT);
  try {
    const a = await h.open();
    await a.eval(() => {
      const now = new Date().toISOString(), st = (d, v) => ({ id: uid(), type: 'stage', date: d, note: '', photos: [], data: { stageValue: v } });
      const dec = (d, refs, ex) => ({ id: uid(), type: 'decoration', date: d, note: '', photos: [], data: Object.assign({ technique: 'glaze', materialIds: refs, application: 'brush', coverage: 'inside', layers: 2, appliedAtStage: 'bisque' }, ex || {}) });
      DB.recipes.push({ id: 'dr1', name: 'DT Opal', updatedAt: now, ingredients: [] });
      DB.materials.push({ id: 'dm1', name: 'DT Patina', cat: 'glaze', brand: 'BOTZ', updatedAt: now });
      DB.pieces.push({ id: 'dp1', name: 'DT Чаша', stage: 'glazed', updatedAt: now, events: [st('2026-11-26', 'bisque'), dec('2026-12-01', ['rec:dr1']), st('2026-12-01', 'glazed')] });
      DB.pieces.push({ id: 'dp2', name: 'DT Планирана', recipe: 'dr1', stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.pieces.push({ id: 'dp3', name: 'DT Купичка', stage: 'glazed', updatedAt: now, events: [dec('2026-12-01', ['mat:dm1'])] });
      // серия с обща глазура и две отделени парчета (разделена докрай)
      DB.series.push({ id: 'ds1', name: 'DT Чинии', code: 'GL-2026-901', count: 2, nextUnitNo: 3, stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque'), dec('2026-12-01', ['rec:dr1'], { coverage: 'full' })] });
      DB.pieces.push({ id: 'dm-a', name: 'DT Чиния /1', seriesId: 'ds1', qty: 1, units: [1], stage: 'bisque', updatedAt: now, events: [st('2026-12-01', 'glazed')] });
      DB.pieces.push({ id: 'dm-b', name: 'DT Чиния счупена', seriesId: 'ds1', qty: 1, units: [2], stage: 'bisque', updatedAt: now, events: [st('2026-11-28', 'broken')] });
      // серия с неотделени бройки — не се пипа
      DB.series.push({ id: 'ds2', name: 'DT Купички', code: 'GL-2026-902', count: 5, nextUnitNo: 6, stage: 'bisque', updatedAt: now, events: [st('2026-11-26', 'bisque')] });
      DB.pieces.push({ id: 'dm-c', name: 'DT Купичка /1', seriesId: 'ds2', qty: 1, units: [1], stage: 'bisque', updatedAt: now, events: [st('2026-12-01', 'glazed')] });
      delete DB._migrations['v1.56.0'];
      save();
    });
    // миграцията при отваряне
    await a.reload();
    const mig = await a.eval(() => ({ s1: findSeries('ds1').stage, s2: findSeries('ds2').stage }));
    ok('migration: fully split series takes the slowest live member (glazed; broken ignored)', mig.s1 === 'glazed', mig);
    ok('series with unsplit units keeps its own stage', mig.s2 === 'bisque', mig);
    const live = await a.eval(() => { const m = DB.pieces.find(x => x.id === 'dm-a'); m.events.push({ id: uid(), type: 'stage', date: '2026-12-05', note: '', photos: [], data: { stageValue: 'fired' } }); recomputePieceStage(m); const s = findSeries('ds1').stage; const c = DB.pieces.find(x => x.id === 'dm-c'); recomputePieceStage(c); return { s, s2: findSeries('ds2').stage }; });
    ok('member moves → fully split series follows at once; partial series not touched', live.s === 'fired' && live.s2 === 'bisque', live);

    // рецептата вижда изделията от стъпките
    const rec = await a.eval(() => { show('recipes'); openRecipeDet('dr1'); return { n: document.getElementById('drec-pieces-n').textContent, t: document.getElementById('drec-pieces-val').innerText }; });
    ok('recipe: pieces from decoration steps + planned + split piece of a fully split series (v1.59.0)', rec.n === '3' && /DT Чаша/.test(rec.t) && /нанесена 2026-12-01/.test(rec.t) && /DT Планирана[\s\S]*планирана/.test(rec.t) && /DT Чиния \/1/.test(rec.t) && !/DT Чинии/.test(rec.t), rec);
    const mat = await a.eval(() => { show('materials'); openMatDet('dm1'); return document.getElementById('dmat-pieces-val').innerText; });
    ok('material: piece from a decoration step', /DT Купичка/.test(mat) && /нанесена 2026-12-01/.test(mat), mat);

    // изделието показва нанесеното
    const pd = await a.eval(() => { show('pieces'); openPieceDet('dp1'); return document.getElementById('det-piece').textContent; });
    ok('piece: "Декорация" with recipe, brush, inside, 2 coats', /Декорация/i.test(pd) && /Глазура: DT Opal/.test(pd) && /С четка · Отвътре · 2 слоя/.test(pd), pd.slice(0, 900));
    const pm = await a.eval(() => { openPieceDet('dm-a'); return document.getElementById('det-piece').textContent; });
    ok('split member: series glaze shown "от серията"', /Глазура: DT Opal/.test(pm) && /от серията/.test(pm), pm.slice(0, 900));
    const pp = await a.eval(() => { openPieceDet('dp2'); return document.getElementById('det-piece').textContent; });
    ok('planned glaze labelled as planned', /Планирана глазура/i.test(pp) && /DT Opal/.test(pp), pp.slice(0, 700));
    const ser = await a.eval(() => { openSeriesDet('ds1'); return document.getElementById('det-series').textContent; });
    ok('series detail: its own decoration', /Глазура: DT Opal/.test(ser) && /Цялостно/.test(ser), ser.slice(0, 900));

    // формулярът
    const f = await a.eval(() => { openPieceDet('dp1'); editPiece(); const l = document.querySelector('label[data-t="ui.glazura-recepta"]').textContent; closeMo('mo-piece'); return { l, opts: [...document.querySelectorAll('#ev-dec-coverage option')].map(o => o.value) }; });
    ok('form label "Планирана глазура"; coverage has inside/outside', f.l === 'Планирана глазура' && f.opts.includes('inside') && f.opts.includes('outside'), f);

    // английски
    const en = await a.eval(() => { pickLanguage('en'); openPieceDet('dp1'); return document.getElementById('det-piece').textContent; });
    ok('English: decoration block', /Decoration/i.test(en) && /Inside/.test(en) && /2 coats/.test(en), en.slice(0, 900));
    ok('no page errors', !a.log.errors.length, a.log.errors);
  } finally { await h.stop(); }
  console.log(failed ? `=== FAIL ${failed} (${passed} ok) ===` : `=== OK (${passed}) ===`);
  process.exit(failed ? 1 : 0);
})();
