/**
 * E. 結親＋生子數學模型 — 好感門檻、成婚機率、待產週期與接傳承/道場模擬
 * 模擬 1000 對候選組合（一律 18 歲以上合規紅線）
 * 執行方式：node tools_node/sim-marriage-child-model.js
 */

const NUM_PAIRS = 1000;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 成婚機率公式：好感 >= 60 才可提親
function marriageProb(affinity, charmDiff, giftTier = 0) {
  if (affinity < 60) return 0;
  const base = 0.25 + (affinity - 60) * 0.015; // 60→25%, 80→55%, 100→85%
  const charmBonus = clamp(charmDiff * 0.005, -0.05, 0.10);
  const giftBonus = giftTier * 0.08;
  return clamp(base + charmBonus + giftBonus, 0.15, 0.98);
}

// 每季懷孕機率（待產定案為 2 季，單季 +0.25 歲）
function conceiveProb(age, existingChildren) {
  if (age < 18 || age > 45) return 0;
  const ageFactor = age <= 30 ? 1.0 : age <= 38 ? 0.8 : 0.5;
  const countFactor = Math.max(0.25, 1 - existingChildren * 0.12);
  return 0.35 * ageFactor * countFactor;
}

function runSimulation() {
  const rng = createRng(20261225);
  let marriedCount = 0;
  let attemptsSum = 0;
  let childCounts = [];

  for (let i = 0; i < NUM_PAIRS; i++) {
    const initAffinity = 60 + Math.floor(rng() * 41); // 60~100
    const charmDiff = Math.floor((rng() - 0.3) * 20);
    let married = false;
    let attempts = 0;

    // 最多提親 4 次（每次失敗不扣死，微升好感或冷卻 1 季）
    for (let a = 1; a <= 4; a++) {
      attempts = a;
      const p = marriageProb(Math.min(100, initAffinity + (a - 1) * 5), charmDiff, 1);
      if (rng() < p) {
        married = true;
        break;
      }
    }

    if (married) {
      marriedCount++;
      attemptsSum += attempts;

      // 模擬成婚後 16 季（4 年），計算生子數（待產固定 2 季）
      let children = 0;
      let pregnantTimer = 0;
      let age = 20 + Math.floor(rng() * 8);

      for (let q = 1; q <= 16; q++) {
        age += 0.25;
        if (pregnantTimer > 0) {
          pregnantTimer--;
          if (pregnantTimer === 0) children++;
          continue;
        }
        if (children < 6 && rng() < conceiveProb(age, children)) {
          pregnantTimer = 2; // 11/20 裁決：待產 2 季
        }
      }
      childCounts.push(children);
    }
  }

  childCounts.sort((a, b) => a - b);
  const meanChildren = childCounts.reduce((a, b) => a + b, 0) / Math.max(1, childCounts.length);
  console.log('=== 結親＋生子 1000 對候選組合模擬結果 ===');
  console.log(`成婚率（最多4次提親）: ${((marriedCount / NUM_PAIRS) * 100).toFixed(1)}%`);
  console.log(`平均提親次數: ${(attemptsSum / Math.max(1, marriedCount)).toFixed(2)} 次`);
  console.log(`婚後 4 年（16 季）生子數: min=${childCounts[0]}, p50=${childCounts[Math.floor(childCounts.length * 0.5)]}, p90=${childCounts[Math.floor(childCounts.length * 0.9)]}, max=${childCounts[childCounts.length - 1]}, mean=${meanChildren.toFixed(2)}`);
}

runSimulation();
