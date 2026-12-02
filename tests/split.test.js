// v1.58.1 — отделено парче взима от серията само изпичанията след отделянето;
// етап, декорация и прогрес на серията след отделянето не са негови.
const path = require('path');
const H = require('./lib/harness');
const ROOT = process.env.GLINA_ROOT || path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (n, c, info) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n + (info !== undefined ? '\n       ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  console.log('split:');
  const h = await H.start(ROOT);
  try {
    const a = await h.open();
    const r = await a.eval(() => {
      const E = (type, date, data, ca) => Object.assign({ id: uid(), type, date, note: '', photos: [], data }, ca ? { createdAt: ca } : {});
      DB.recipes.push({ id: 'xr1', name: 'XR Green', ingredients: [] });
      DB.series.push({ id: 'xs1', name: 'XS', code: 'GL-2026-970', count: 4, nextUnitNo: 5, stage: 'bisque', events: [
        E('stage', '2026-11-25', { stageValue: 'bone-dry' }),
        E('firing', '2026-11-27', { firingPurpose: 'bisque' }),
        E('decoration', '2026-12-01', { technique: 'glaze', materialIds: ['rec:xr1'] }),
        E('stage', '2026-12-01', { stageValue: 'glazed' }),
        E('decoration', '2026-12-01', { technique: 'glaze', materialIds: ['rec:xr1'] }, '2026-12-01T16:00:00.000Z'),
        E('firing', '2026-12-05', { firingPurpose: 'glaze' })] });
      // отделено преди общата глазура (и със своя глазура)
      DB.pieces.push({ id: 'xa', name: 'XA', seriesId: 'xs1', qty: 1, units: [3], createdAt: '2026-11-30T08:15:00.000Z', events: [E('decoration', '2026-11-28', { technique: 'glaze', materialIds: ['mat:pat'] }), E('stage', '2026-11-28', { stageValue: 'glazed' })] });
      // отделено в деня на общата глазура, следобед
      DB.pieces.push({ id: 'xb', name: 'XB', seriesId: 'xs1', qty: 1, units: [4], createdAt: '2026-12-01T15:04:00.000Z', events: [] });
      // старо, без дата на отделяне
      DB.pieces.push({ id: 'xc', name: 'XC', seriesId: 'xs1', qty: 1, units: [2], events: [] });
      const g = id => DB.pieces.find(x => x.id === id), lab = o => _effectiveEvents(o).filter(e => e._fromSeries).map(e => e.type + ':' + e.date + (e.createdAt ? '@' : ''));
      ['xa', 'xb', 'xc'].forEach(id => recomputePieceStage(g(id)));
      return { a: lab(g('xa')), b: lab(g('xb')), c: lab(g('xc')), sa: g('xa').stage, sb: g('xb').stage };
    });
    ok('split before: only history before the split + later firings', JSON.stringify(r.a) === JSON.stringify(['stage:2026-11-25', 'firing:2026-11-27', 'firing:2026-12-05']), r.a);
    ok('split the same day: dated steps of that day still reach; a timed step after the split does not', JSON.stringify(r.b) === JSON.stringify(['stage:2026-11-25', 'firing:2026-11-27', 'decoration:2026-12-01', 'stage:2026-12-01', 'firing:2026-12-05']), r.b);
    ok('legacy member without a split date: unchanged (all shared)', r.c.length === 6, r.c);
    ok('stage from the glaze firing still reaches the split piece', r.sa === 'fired' && r.sb === 'fired', r);
    // рецептата: само записите със собствена стъпка или серията
    const rec = await a.eval(() => { show('recipes'); openRecipeDet('xr1'); return document.getElementById('drec-pieces-val').textContent; });
    ok('recipe lists the series, not the split piece with its own glaze', /XS/.test(rec) && !/XA/.test(rec), rec);
    // подсказка в стъпка на серия
    const hint = await a.eval(() => { show('pieces'); openSeriesDet('xs1'); openEventMo('decoration'); const t = document.getElementById('ev-ser-hint'); const out = { d: t.style.display, t: t.textContent }; closeMo('mo-event'); return out; });
    ok('series step: hint names the split pieces (1 unsplit)', hint.d === '' && /неотделените 1 бр/.test(hint.t) && /XA/.test(hint.t), hint);
    const fire = await a.eval(() => { openEventMo('firing'); const d = document.getElementById('ev-ser-hint').style.display; closeMo('mo-event'); return d; });
    ok('firing: no hint (firings reach split pieces)', fire === 'none');
    // нова стъпка помни момента
    const ca = await a.eval(() => { openPieceDet('xa'); openEventMo('progress'); document.getElementById('ev-date').value = '2026-12-06'; saveEvent(); const e = DB.pieces.find(x => x.id === 'xa').events.slice(-1)[0]; return e.createdAt; });
    ok('new steps get createdAt', /^\d{4}-\d\d-\d\dT/.test(ca || ''), ca);
    // подразделяне пази момента на първото отделяне
    const sub = await a.eval(() => { const g = DB.pieces.find(x => x.id === 'xa'); g.units = [3, 5]; g.qty = 2; const made = _grpSplit(g, [[5]]); return made && made[0] ? made[0].seriesSplitAt : DB.pieces.find(x => x.units && x.units[0] === 5).seriesSplitAt; });
    ok('sub-split keeps the first split moment', sub === '2026-11-30T08:15:00.000Z', sub);
    ok('no page errors', !a.log.errors.length, a.log.errors);
  } finally { await h.stop(); }
  console.log(failed ? `=== FAIL ${failed} (${passed} ok) ===` : `=== OK (${passed}) ===`);
  process.exit(failed ? 1 : 0);
})();
