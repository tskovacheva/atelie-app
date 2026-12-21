// v1.60.0 — себестойност на глазурата от „Цена“ на материалите (domain/cost.js):
// € за 100 г суха смес и за партидата; материал без цена — „поне“ и списък; цена
// за л/бр не се превръща; партидата — по реалните грамове. Нищо не се записва.
const path = require('path');
const H = require('./lib/harness');
const ROOT = process.env.GLINA_ROOT || path.resolve(__dirname, '..');
let failed = 0, passed = 0;
const ok = (n, c, info) => { if (c) { passed++; console.log('  ok   ' + n); } else { failed++; console.log('  FAIL ' + n + (info !== undefined ? '\n       ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  console.log('cost:');
  const h = await H.start(ROOT);
  try {
    const a = await h.open();
    const u = await a.eval(() => ({
      kg: matPricePerG({ cost: 4.5, costUnit: 'kg' }), g: matPricePerG({ cost: '0,2', costUnit: 'g' }),
      l: matPricePerG({ cost: 3, costUnit: 'L' }), none: matPricePerG({ costUnit: 'kg' }), empty: matPricePerG({ cost: '', costUnit: 'kg' }),
      full: recCost([{ matId: 'a', pct: 60 }, { matId: 'b', pct: 40 }, { matId: 'c', pct: 10, add: true }],
        [{ id: 'a', cost: 2, costUnit: 'kg' }, { id: 'b', cost: 10, costUnit: 'kg' }, { id: 'c', cost: 100, costUnit: 'kg' }], 500),
      part: recCost([{ matId: 'a', pct: 50 }, { matId: 'x', pct: 50, name: 'Без цена' }, { name: 'само име', pct: 0 }], [{ id: 'a', cost: 2, costUnit: 'kg' }, { id: 'x', name: 'Без цена' }], 0),
      grams: costOfGrams([{ matId: 'a', g: 300 }, { matId: 'b', g: 0 }], [{ id: 'a', cost: 2, costUnit: 'kg' }])
    }));
    ok('price per gram: kg and g; L, empty and missing are "no price"', u.kg === 0.0045 && u.g === 0.2 && u.l === null && u.none === null && u.empty === null, u);
    // 60 г × 0,002 + 40 × 0,01 + 10 × 0,1 = 0,12 + 0,4 + 1 = 1,52 € за 110 г → 1,3818 € / 100 г; партида 500 г основа → 7,60 €
    ok('per 100 g dry mix includes the additives; batch by base grams', Math.abs(u.full.per100 - 1.52 / 110 * 100) < 1e-9 && Math.abs(u.full.batch - 7.6) < 1e-9 && u.full.full && u.full.batchDry === 550, u.full);
    ok('missing price: listed with its share, not counted as zero', !u.part.full && u.part.missing.length === 1 && u.part.missing[0].name === 'Без цена' && u.part.missing[0].share === 0.5 && Math.abs(u.part.per100 - 0.1) < 1e-9 && u.part.batch === null, u.part);
    ok('costOfGrams: real grams; zero grams skipped', Math.abs(u.grams.cost - 0.6) < 1e-9 && u.grams.full && u.grams.dry === 300, u.grams);

    await a.eval(() => {
      const now = new Date().toISOString();
      DB.materials.push({ id: 'ca', name: 'CT Фелдшпат', cat: 'base', cost: 2, costUnit: 'kg', updatedAt: now },
        { id: 'cb', name: 'CT Каолин', cat: 'base', updatedAt: now }, { id: 'cc', name: 'CT Кобалт', cat: 'ox', cost: 165.3, costUnit: 'kg', updatedAt: now });
      DB.recipes.push({ id: 'cr', name: 'CT Глазура', updatedAt: now, ingredients: [{ matId: 'ca', name: 'CT Фелдшпат', pct: 80 }, { matId: 'cb', name: 'CT Каолин', pct: 20 }, { matId: 'cc', name: 'CT Кобалт', pct: 1, add: true }] });
      DB.recipes.push({ id: 'cn', name: 'CT Без цени', updatedAt: now, ingredients: [{ matId: 'cb', name: 'CT Каолин', pct: 100 }] });
      save();
    });
    const d = await a.eval(() => {
      show('recipes'); openRecipeDet('cr'); document.getElementById('drec-batch').value = '1000'; calcG();
      const t = document.getElementById('drec-cost').innerText;
      openRecipeDet('cn'); const n = document.getElementById('drec-cost').innerText;
      const m = DB.materials.find(x => x.id === 'cb'); m.cost = 5; m.costUnit = 'kg';
      openRecipeDet('cr'); document.getElementById('drec-batch').value = '1000'; calcG(); const f = document.getElementById('drec-cost').innerText;
      const st = JSON.stringify(DB.recipes.find(x => x.id === 'cr'));
      return { t, n, f, st };
    });
    // 80×0,002 + 1×0,1653 = 0,3253 € за 101 г → 0,322 € / 100 г; партида 1000 → 3,25 €
    ok('recipe: "at least" with the share and names of the unpriced', /поне 0,32 €/.test(d.t) && /партида 1000 г → поне 3,25 €/.test(d.t) && /Без цена \(19[,.]8% от сместа/.test(d.t) && /CT Каолин/.test(d.t), d.t);
    ok('no ingredient priced: says where the price goes', /Никоя съставка няма цена/.test(d.n), d.n);
    // + 20×0,005 = 0,1 → 0,4253 € за 101 г → 0,42 €; партида → 4,25 €
    ok('price added on the material → full cost at once (derived)', /^СЕБЕСТОЙНОСТ\s*0,42 €/i.test(d.f) && /4,25 €/.test(d.f) && !/поне/.test(d.f) && !/Без цена/.test(d.f), d.f);
    ok('nothing stored on the recipe', !/cost|per100/.test(d.st), d.st);
    const en = await a.eval(() => { pickLanguage('en'); openRecipeDet('cr'); calcG(); const t = document.getElementById('drec-cost').innerText; pickLanguage('bg'); return t; });
    ok('English', /per 100 g dry mix/.test(en) && /COST|Cost/.test(en), en);
    ok('no JS errors', a.log.errors.length === 0, a.log.errors);
  } finally { await h.stop(); }
  console.log((failed ? 'FAILED ' : 'OK ') + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
