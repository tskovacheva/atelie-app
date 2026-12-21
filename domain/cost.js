// Глина · domain/cost.js — себестойност на глазурата от цените на суровините (v1.60.0)
// Чисти функции — без DOM и без глобално състояние. Нищо не се записва: цената се
// смята от „Цена“ на материала при всяко отваряне, затова следва последната цена.
//
// Цената на материала е за мерната му единица (costUnit). Смята се само за тегло —
// „kg“ и „g“; цена за литър, брой и т.н. не може да се превърне в грамове, затова
// такъв материал е „без цена“. Празна цена е „не е въведена“, не нула.

function _n(v) { if (v == null || v === '') return null; var x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; }

// € за 1 г или null.
export function matPricePerG(m) {
  if (!m) return null;
  var c = _n(m.cost);
  if (c == null || c < 0) return null;
  if (m.costUnit === 'kg') return c / 1000;
  if (m.costUnit === 'g') return c;
  return null;
}

// grams — [{matId, name, g}]; mats — DB.materials.
// → { cost (€ за претеглените съставки с цена), dry (всички г), pricedG,
//     missing:[{matId, name, g}] — без цена или без материал, full }
export function costOfGrams(grams, mats) {
  var byId = {};
  (mats || []).forEach(function (m) { if (m && m.id) byId[m.id] = m; });
  var cost = 0, dry = 0, pricedG = 0, missing = [];
  (grams || []).forEach(function (x) {
    var g = _n(x && x.g) || 0;
    if (g <= 0) return;
    dry += g;
    var m = x.matId && x.matId !== '__c' ? byId[x.matId] : null, p = matPricePerG(m);
    if (p == null) { missing.push({ matId: m ? m.id : null, name: (m && m.name) || (x && x.name) || '', g: g }); return; }
    cost += p * g; pricedG += g;
  });
  return { cost: cost, dry: dry, pricedG: pricedG, missing: missing, full: missing.length === 0 };
}

// Рецепта: процентите са грамове на 100 г основа (добавките — над нея).
// per100 — € за 100 г суха смес (основа + добавки); batch — € за партида с основа base г.
export function recCost(ings, mats, base) {
  var rows = (ings || []).map(function (i) { return { matId: i && i.matId, name: i && i.name, g: _n(i && i.pct) || 0 }; });
  var c = costOfGrams(rows, mats);
  var b = _n(base) || 0;
  return {
    per100: c.dry > 0 ? c.cost / c.dry * 100 : null,
    batch: b > 0 ? c.cost * b / 100 : null,
    batchDry: b > 0 ? c.dry * b / 100 : null,
    pricedShare: c.dry > 0 ? c.pricedG / c.dry : 0,
    missing: c.missing.map(function (x) { return { matId: x.matId, name: x.name, share: c.dry > 0 ? x.g / c.dry : 0 }; }),
    full: c.full
  };
}
