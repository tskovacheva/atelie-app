// v1.59.0 — глазура → изделия и тестове: изчислено от стъпките „Декорация“,
// „Планирана глазура“ и връзката на теста; по глини; цялата линия от версии
// с етикет на версията (или само тази); купената глазура в материала;
// филтър „Глазура“ в „Изделия“.
const path = require('path');
const H = require('./lib/harness');
const ROOT = process.env.GLINA_ROOT || path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (n, c, info) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n + (info !== undefined ? '\n       ' + JSON.stringify(info).slice(0, 900) : '')); } };

(async () => {
  console.log('glz:');
  const h = await H.start(ROOT);
  try {
    const a = await h.open();
    await a.eval(() => {
      const now = new Date().toISOString();
      const dec = (d, refs, ex) => ({ id: uid(), type: 'decoration', date: d, note: '', photos: [], data: Object.assign({ technique: 'glaze', materialIds: refs }, ex || {}) });
      DB.materials.push({ id: 'gc1', name: 'GZ Бяла глина', cat: 'clays', updatedAt: now }, { id: 'gc2', name: 'GZ Червена глина', cat: 'clays', updatedAt: now },
        { id: 'gm1', name: 'GZ Патина', cat: 'glaze', updatedAt: now }, { id: 'gox', name: 'GZ CuO', cat: 'ox', updatedAt: now });
      DB.recipes.push({ id: 'gv1', name: 'GZ Opal', lineageId: 'gv1', version: 1, updatedAt: now, ingredients: [] },
        { id: 'gv2', name: 'GZ Opal зелена', lineageId: 'gv1', version: 2, updatedAt: now, ingredients: [], batches: [{ id: 'gb1', date: '2026-11-30', items: [] }] },
        { id: 'go', name: 'GZ Друга', updatedAt: now, ingredients: [] });
      DB.pieces.push({ id: 'gp1', name: 'GZ Чаша бяла', clay: 'gc1', stage: 'glazed', updatedAt: now, events: [dec('2026-12-01', ['rec:gv2'], { batches: { gv2: 'gb1' } })] },
        { id: 'gp2', name: 'GZ Чаша червена', clay: 'gc2', stage: 'glazed', updatedAt: now, events: [dec('2026-12-02', ['rec:gv1', 'rec:gv2', 'mat:gox'])] },
        { id: 'gp3', name: 'GZ Планирана', clay: 'gc2', recipe: 'gv1', stage: 'bisque', updatedAt: now, events: [] },
        { id: 'gp4', name: 'GZ Купичка', clay: 'gc1', stage: 'glazed', updatedAt: now, events: [dec('2026-12-01', ['mat:gm1'])] },
        { id: 'gp5', name: 'GZ Без глазура', clay: 'gc1', stage: 'bisque', updatedAt: now, events: [] },
        { id: 'gp6', name: 'GZ Друга чаша', clay: 'gc1', stage: 'glazed', updatedAt: now, events: [dec('2026-12-01', ['rec:go'])] });
      DB.series.push({ id: 'gs1', name: 'GZ Серия', code: 'GL-2026-950', count: 4, nextUnitNo: 2, clay: 'gc1', stage: 'glazed', updatedAt: now, events: [dec('2026-12-01', ['rec:gv1'])] });
      DB.pieces.push({ id: 'gs1-a', name: 'GZ Серия /1', seriesId: 'gs1', qty: 1, units: [1], clay: 'gc1', stage: 'glazed', updatedAt: now, events: [] });
      DB.tests.push({ id: 'gt1', kind: 'glaze', recipeId: 'gv2', clay: 'gc2', date: '2026-11-29', temp: 1240, updatedAt: now });
      save();
    });

    const r = await a.eval(() => {
      show('recipes'); openRecipeDet('gv1');
      const all = { n: document.getElementById('drec-pieces-n').textContent, t: document.getElementById('drec-pieces-val').innerText, mode: document.getElementById('drec-glz-mode').innerText, tests: document.getElementById('drec-tests').innerText };
      rdGlzMode(0);
      const only = { n: document.getElementById('drec-pieces-n').textContent, t: document.getElementById('drec-pieces-val').innerText, tests: document.getElementById('drec-tests').innerText };
      rdGlzMode(1);
      const g = [...document.querySelectorAll('#drec-pieces-val .glz-g')].map(x => x.textContent);
      return { all, only, g };
    });
    ok('recipe: whole line by default — pieces, series, split piece, planned, test', r.all.n === '6' && /GZ Чаша бяла/.test(r.all.t) && /GZ Чаша червена/.test(r.all.t) && /GZ Серия\s*серия/.test(r.all.t) && /GZ Серия \/1/.test(r.all.t) && /GZ Планирана/.test(r.all.t) && /тест/.test(r.all.t), r.all);
    ok('grouped by clay, biggest group first', r.g.length === 2 && /^GZ Бяла глина · 3/.test(r.g[0]) && /^GZ Червена глина · 3/.test(r.g[1]), r.g);
    ok('version chip per row; layering „v1 + v2“; oxide shown as „с …“', /v1 \+ v2/.test(r.all.t) && /с GZ CuO/.test(r.all.t), r.all.t);
    ok('batch shown on the row', /партида 2026-11-30/.test(r.all.t), r.all.t);
    ok('series row counts unsplit units; split piece marked „от серията“', /серия · 3 бр\./.test(r.all.t) && /отделено · от серията/.test(r.all.t), r.all.t);
    ok('other recipes are not mixed in', !/GZ Друга чаша/.test(r.all.t) && !/GZ Купичка/.test(r.all.t), r.all.t);
    ok('toggle shown with the version count', /Цялата линия \(2 версии\)/.test(r.all.mode) && /Само v1/.test(r.all.mode), r.all.mode);
    ok('„Само v1“: only v1 uses; v2 on a layered piece shown as „с v2“', r.only.n === '4' && !/GZ Чаша бяла/.test(r.only.t) && /с v2/.test(r.only.t), r.only);
    ok('tests section follows the line (v2 test with its version) and the toggle', /v2/.test(r.all.tests) && /2026-11-29/.test(r.all.tests) && !/2026-11-29/.test(r.only.tests), [r.all.tests, r.only.tests]);

    const m = await a.eval(() => { show('materials'); openMatDet('gm1'); const t = document.getElementById('dmat-pieces-val').innerText; openMatDet('gox'); return { t, ox: document.getElementById('dmat-pieces-val').innerText }; });
    ok('bought glaze (material): same list, grouped by clay', /GZ Бяла глина · 1/.test(m.t) && /GZ Купичка/.test(m.t) && /нанесена 2026-12-01/.test(m.t), m);

    const f = await a.eval(() => {
      show('pieces'); resetPcFilters(); togglePcFilters();
      const side = document.getElementById('pc-side').innerText;
      PC.glazes = ['lin:gv1']; renderPieces();
      const names = [...document.querySelectorAll('#pieces-grid .pc-n, #pieces-grid [class*="name"]')].map(x => x.textContent).join('|') || document.getElementById('pieces-grid').innerText;
      const act = document.getElementById('pc-active').innerText;
      PC.glazes = ['mat:gm1']; renderPieces(); const n2 = document.getElementById('pieces-grid').innerText;
      PC.glazes = []; activeFilters.pc = { noglz: true }; renderPieces(); const n3 = document.getElementById('pieces-grid').innerText;
      resetPcFilters();
      return { side, names, act, n2, n3 };
    });
    ok('filter „Глазура“: one chip per line, bought glazes too, oxides not', /ГЛАЗУРА|Глазура/.test(f.side) && /GZ Opal \(2 версии\)/.test(f.side) && /GZ Патина/.test(f.side) && !/GZ CuO/.test(f.side), f.side);
    ok('filter by the line: applied + planned + series, not others', /GZ Чаша бяла/.test(f.names) && /GZ Чаша червена/.test(f.names) && /GZ Планирана/.test(f.names) && /GZ Серия/.test(f.names) && !/GZ Купичка/.test(f.names) && !/GZ Друга чаша/.test(f.names), f.names);
    ok('active chip names the line', /GZ Opal \(2 версии\)/.test(f.act), f.act);
    ok('filter by a bought glaze', /GZ Купичка/.test(f.n2) && !/GZ Чаша бяла/.test(f.n2), f.n2);
    ok('„Без глазура“ now also reads the decoration steps', /GZ Без глазура/.test(f.n3) && !/GZ Купичка/.test(f.n3) && !/GZ Чаша бяла/.test(f.n3), f.n3);
    const st = await a.eval(() => JSON.stringify(DB.pieces.find(x => x.id === 'gp1')) + JSON.stringify(DB.recipes.find(x => x.id === 'gv1')));
    ok('nothing stored: no back-references on pieces or recipes', !/uses|glzUses|pieces/.test(st), st.slice(0, 300));
    ok('no JS errors', a.log.errors.length === 0, a.log.errors);
  } finally { await h.stop(); }
  console.log((failed ? 'FAILED ' : 'OK ') + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
