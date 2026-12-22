/**
 * F. 抽卡／教官池／盲盒機率與保底模擬腳本
 * 對齊 doc_spec_1186 §12：軟保底 + 硬保底、公開機率、10,000 次模擬
 * 執行方式：node tools_node/sim-gacha-pity-model.js
 */

const TOTAL_PULLS = 10000;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function simulatePool(name, cfg, seed) {
  const rng = createRng(seed);
  let pity = 0;
  const hitDistances = [];
  let ssrCount = 0;
  let srCount = 0;
  let rCount = 0;

  for (let i = 0; i < TOTAL_PULLS; i++) {
    pity++;
    let ssrRate = cfg.baseSSR;
    if (pity >= cfg.hardPity) {
      ssrRate = 1.0;
    } else if (pity >= cfg.softPityStart) {
      ssrRate = Math.min(1.0, cfg.baseSSR + (pity - cfg.softPityStart + 1) * cfg.softPityStep);
    }

    const roll = rng();
    if (roll < ssrRate) {
      ssrCount++;
      hitDistances.push(pity);
      pity = 0;
    } else if (roll < ssrRate + cfg.baseSR) {
      srCount++;
    } else {
      rCount++;
    }
  }

  hitDistances.sort((a, b) => a - b);
  const meanDist = hitDistances.reduce((a, b) => a + b, 0) / Math.max(1, hitDistances.length);
  const hardPityHits = hitDistances.filter((d) => d === cfg.hardPity).length;
  const p = (q) => hitDistances[Math.floor(hitDistances.length * q)] || 0;

  console.log(`\n--- ${name} ---`);
  console.log(`SSR 實測綜合出貨率: ${((ssrCount / TOTAL_PULLS) * 100).toFixed(2)}% (SR=${((srCount / TOTAL_PULLS) * 100).toFixed(1)}%, R=${((rCount / TOTAL_PULLS) * 100).toFixed(1)}%)`);
  console.log(`平均出貨抽數: ${meanDist.toFixed(1)} 抽 | P50=${p(0.5)} | P90=${p(0.9)} | max=${hitDistances[hitDistances.length - 1]}`);
  console.log(`撞硬保底(${cfg.hardPity})比例: ${((hardPityHits / Math.max(1, hitDistances.length)) * 100).toFixed(2)}%`);
}

// 已裁定 12/22：主池一抽 150、十連 1350、硬保底 50 抽（軟保底 35 抽起 +6%/抽）
simulatePool('名將／支援卡教官池（主卡池，50抽硬保底）', {
  baseSSR: 0.015,
  baseSR: 0.12,
  softPityStart: 35,
  softPityStep: 0.06,
  hardPity: 50,
}, 20261226);

simulatePool('市集／節慶盲盒（小池）', {
  baseSSR: 0.03,
  baseSR: 0.20,
  softPityStart: 20,
  softPityStep: 0.06,
  hardPity: 35,
}, 20261227);
