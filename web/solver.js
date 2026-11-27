// RE:ZIP 웹 데모용 조합 엔진 (engine/rezip/optimize.py 와 같은 정의)
// - 편익: 같은 격자를 같은 유형 시설 여러 곳이 덮어도 한 번만 센다
// - coverage : 분기한정(branch & bound) 정확해. 편익이 부분모듈(submodular)이라
//              "남은 빈집의 개별 편익 합"이 유효한 상한이 된다.
(function (root) {
  "use strict";

  const TYPES = ["parking", "shelter", "garden", "workshop"];

  function prepare(data, params) {
    const w = (t) => (params.weights[t] ?? 1);
    const opts = data.options.filter((o) => {
      if (w(o.type) <= 0) return false;
      if (params.consentOnly) {
        const c = data.candidates.find((c) => c.id === o.candidate);
        if (!c.consent) return false;
      }
      return true;
    });
    const n = data.cells.length;
    const val = {};
    for (const t of TYPES) val[t] = data.values[t].map((v) => v * w(t));
    for (const o of opts) {
      o.solo = o.covers.reduce((s, i) => s + val[o.type][i], 0);
    }
    return { opts, val, n };
  }

  function evaluate(data, picks, params) {
    const { val } = prepare(data, params);
    const seen = {};
    let actual = 0, naive = 0, cost = 0;
    const newly = {};
    for (const o of picks) {
      cost += o.cost;
      seen[o.type] = seen[o.type] || new Set();
      let solo = 0;
      for (const i of o.covers) {
        solo += val[o.type][i];
        if (!seen[o.type].has(i)) {
          seen[o.type].add(i);
          actual += val[o.type][i];
          if (data.values[o.type][i] > 0) newly[o.type] = (newly[o.type] || 0) + data.targetPop[o.type][i];
        }
      }
      naive += solo;
    }
    return { cost, naive, actual, newly, remaining: params.budget - cost };
  }

  function groupByCandidate(opts) {
    const m = new Map();
    for (const o of opts) {
      if (!m.has(o.candidate)) m.set(o.candidate, []);
      m.get(o.candidate).push(o);
    }
    return [...m.values()];
  }

  // 비교 기준 ⓐ: 빈집별 개별 편익이 가장 큰 용도를 고른 뒤 비용 낮은 순으로 담기
  function cheapestFirst(data, params) {
    const { opts } = prepare(data, params);
    const best = groupByCandidate(opts).map((g) => g.reduce((a, b) => (b.solo > a.solo ? b : a)));
    best.sort((a, b) => a.cost - b.cost || a.candidate.localeCompare(b.candidate));
    const picks = [];
    let spent = 0;
    for (const o of best) if (spent + o.cost <= params.budget) { picks.push(o); spent += o.cost; }
    return picks;
  }

  // 공통 분기한정. gain(o, state) 로 한계 편익을 계산하고 apply/undo 로 상태를 바꾼다.
  function branchAndBound(groups, budget, gain, apply, undo) {
    groups.sort((a, b) => Math.max(...b.map((o) => o.solo)) - Math.max(...a.map((o) => o.solo)));
    let bestVal = -1, bestPicks = [];
    const cur = [];
    function bound(k, left) {
      let s = 0;
      for (let j = k; j < groups.length; j++) {
        let m = 0;
        for (const o of groups[j]) if (o.cost <= left && o.solo > m) m = o.solo;
        s += m;
      }
      return s;
    }
    function dfs(k, left, value) {
      if (value > bestVal + 1e-9) { bestVal = value; bestPicks = cur.slice(); }
      if (k === groups.length) return;
      if (value + bound(k, left) <= bestVal + 1e-9) return;
      for (const o of groups[k]) {
        if (o.cost > left) continue;
        const g = gain(o);
        apply(o); cur.push(o);
        dfs(k + 1, left - o.cost, value + g);
        cur.pop(); undo(o);
      }
      dfs(k + 1, left, value); // 이 빈집은 선택하지 않음
    }
    dfs(0, budget, 0);
    return bestPicks;
  }

  // 비교 기준 ⓑ: 개별 편익 단순 합산 최대화
  function naiveSum(data, params) {
    const { opts } = prepare(data, params);
    return branchAndBound(groupByCandidate(opts), params.budget, (o) => o.solo, () => {}, () => {});
  }

  // RE:ZIP: 커버리지 최적화 (중복 제거 편익 최대화)
  function coverage(data, params) {
    const { opts, val, n } = prepare(data, params);
    const cnt = {};
    for (const t of TYPES) cnt[t] = new Uint8Array(n);
    const gain = (o) => {
      let g = 0;
      for (const i of o.covers) if (cnt[o.type][i] === 0) g += val[o.type][i];
      return g;
    };
    const apply = (o) => { for (const i of o.covers) cnt[o.type][i]++; };
    const undo = (o) => { for (const i of o.covers) cnt[o.type][i]--; };
    return branchAndBound(groupByCandidate(opts), params.budget, gain, apply, undo);
  }

  function compare(data, params) {
    return [
      { method: "ⓐ 비용 낮은 순", key: "cheap", picks: cheapestFirst(data, params) },
      { method: "ⓑ 단순 합산 최대화", key: "naive", picks: naiveSum(data, params) },
      { method: "RE:ZIP 커버리지 최적화", key: "rezip", picks: coverage(data, params) },
    ].map((r) => ({ ...r, ...evaluate(data, r.picks, params) }));
  }

  function marginal(data, picks, params) {
    const total = evaluate(data, picks, params).actual;
    return picks.map((o) => ({ o, m: total - evaluate(data, picks.filter((p) => p !== o), params).actual }));
  }

  const api = { compare, evaluate, marginal, TYPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RezipSolver = api;
})(this);
