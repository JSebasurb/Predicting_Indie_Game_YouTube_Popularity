/* Motor de inferencia en JavaScript: replica el pipeline de scikit-learn
 * (imputación, log1p, estandarización, one-hot, TF-IDF y regresión logística multinomial)
 * a partir de model.json. No usa librerías externas. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.PopModel = factory(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const isMissing = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && !isFinite(v));

  // Equivale al token_pattern por defecto de scikit-learn: secuencias de 2 o más caracteres de palabra
  function tokenize(text) {
    return String(text === null || text === undefined ? "" : text).toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || [];
  }

  // TF-IDF del título (unigramas y bigramas, tf sublineal, norma L2 sobre el vocabulario)
  function textEntries(model, title) {
    const t = model.text;
    const tokens = tokenize(title);
    const counts = new Map();
    for (let n = t.ngram_range[0]; n <= t.ngram_range[1]; n++) {
      for (let i = 0; i + n <= tokens.length; i++) {
        const term = tokens.slice(i, i + n).join(" ");
        if (has(t.vocab, term)) counts.set(term, (counts.get(term) || 0) + 1);
      }
    }
    const entries = [];
    let sq = 0;
    counts.forEach((count, term) => {
      const idx = t.vocab[term];
      const tf = t.sublinear_tf ? 1 + Math.log(count) : count;
      const value = tf * t.idf[idx];
      entries.push({ idx, term, value });
      sq += value * value;
    });
    const norm = sq > 0 ? Math.sqrt(sq) : 1;
    entries.forEach((e) => { e.value /= norm; });
    return entries;
  }

  function withDerived(raw) {
    const input = Object.assign({}, raw);
    if (isMissing(input.title_length)) input.title_length = Array.from(String(input.title || "")).length;
    if (isMissing(input.subscriber_hidden)) input.subscriber_hidden = isMissing(input.subscriber_count) ? 1 : 0;
    return input;
  }

  function numericValues(block, input) {
    return block.columns.map((col, i) => {
      let v = isMissing(input[col]) ? block.median[i] : Number(input[col]);
      if (!isFinite(v)) v = block.median[i];
      if (block.log) v = Math.log1p(Math.max(v, 0));
      return (v - block.mean[i]) / block.scale[i];
    });
  }

  // Vector de características completo (antes de la selección), igual que la salida del preprocesador
  function featurize(model, raw) {
    const input = withDerived(raw);
    const x = new Float64Array(model.n_features_full);
    const off = model.offsets;
    ["num_log", "num_lin"].forEach((name) => {
      if (!model[name]) return;
      numericValues(model[name], input).forEach((v, i) => { x[off[name] + i] = v; });
    });
    if (model.cat) {
      model.cat.columns.forEach((col) => {
        const value = String(isMissing(input[col]) ? "desconocido" : input[col]);
        const map = model.cat.values[col] || {};
        const idx = has(map, value) ? map[value] : model.cat.infrequent[col];
        if (idx !== null && idx !== undefined) x[off.cat + idx] = 1;
      });
    }
    const entries = model.text ? textEntries(model, input[model.text.column]) : [];
    entries.forEach((e) => { x[off.text + e.idx] = e.value; });
    return { x, entries };
  }

  function softmax(logits) {
    const m = Math.max.apply(null, logits);
    const exps = logits.map((l) => Math.exp(l - m));
    const s = exps.reduce((a, b) => a + b, 0);
    return exps.map((e) => e / s);
  }

  // Predice y explica: contribución de cada grupo de variables y de cada palabra del título a cada puntaje
  function predict(model, raw) {
    const { x, entries } = featurize(model, raw);
    const K = model.coef.length;
    const keep = model.select;
    const m = model.coef[0].length;
    const logits = model.intercept.slice();
    const byGroup = {};
    const posOf = new Map();
    for (let t = 0; t < m; t++) {
      const j = keep ? keep[t] : t;
      posOf.set(j, t);
      const xv = x[j];
      if (xv === 0) continue;
      const g = model.groups[j];
      if (!byGroup[g]) byGroup[g] = new Array(K).fill(0);
      for (let k = 0; k < K; k++) {
        const c = model.coef[k][t] * xv;
        logits[k] += c;
        byGroup[g][k] += c;
      }
    }
    const terms = entries.map((e) => {
      const t = posOf.get(model.offsets.text + e.idx);
      const contrib = new Array(K).fill(0);
      if (t !== undefined) for (let k = 0; k < K; k++) contrib[k] = model.coef[k][t] * e.value;
      return { term: e.term, contrib };
    });
    const proba = softmax(logits);
    let pred = 0;
    proba.forEach((p, k) => { if (p > proba[pred]) pred = k; });
    return { proba, logits, pred, groups: byGroup, terms };
  }

  return { predict, tokenize, featurize };
});
