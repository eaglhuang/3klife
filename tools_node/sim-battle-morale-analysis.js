/**
 * M. 戰場兵種相剋與士氣數值敏感度分析腳本（僅供分析，不改核心規則）
 * 比較不同相剋倍率（1.15x / 1.25x / 1.35x）與士氣崩潰線（20 / 25 / 30）對 1000 場對戰的影響
 * 執行方式：node tools_node/sim-battle-morale-analysis.js
 */

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function runBatch(counterMult, routThreshold, seed) {
  const rng = createRng(seed);
  const battles = 1000;
  let counterWins = 0;
  let routFinishes = 0;
  let avgRounds = 0;

  for (let b = 0; b < battles; b++) {
    // A 剋制 B（加入雙方武將素質浮動 ±18%，檢驗高素質逆轉相剋的空間）
    let hpA = 1000, hpB = 1000;
    let morA = 100, morB = 100;
    const heroPowerA = 0.85 + rng() * 0.30;
    const heroPowerB = 0.85 + rng() * 0.30;
    let round = 0;

    while (hpA > 0 && hpB > 0 && morA > routThreshold && morB > routThreshold && round < 20) {
      round++;
      const morFactorA = 0.75 + (morA / 100) * 0.35;
      const morFactorB = 0.75 + (morB / 100) * 0.35;

      const dmgAtoB = Math.round((85 + rng() * 25) * counterMult * heroPowerA * morFactorA);
      const dmgBtoA = Math.round((85 + rng() * 25) * (2 - counterMult) * heroPowerB * morFactorB);

      hpB = Math.max(0, hpB - dmgAtoB);
      hpA = Math.max(0, hpA - dmgBtoA);

      // 戰損轉士氣打擊
      morB = Math.max(0, morB - (dmgAtoB / 1000) * 65);
      morA = Math.max(0, morA - (dmgBtoA / 1000) * 65);
    }

    avgRounds += round;
    if (morA <= routThreshold || morB <= routThreshold) routFinishes++;
    if (hpA > hpB || (morB <= routThreshold && morA > routThreshold)) counterWins++;
  }

  console.log(
    `相剋=${counterMult.toFixed(2)}x | 潰敗線=${routThreshold} => 剋制方勝率=${((counterWins / battles) * 100).toFixed(1)}% | 士氣潰敗結束占比=${((routFinishes / battles) * 100).toFixed(1)}% | 平均回合=${(avgRounds / battles).toFixed(1)}`
  );
}

console.log('=== 戰場兵種相剋與士氣敏感度分析（每組 1000 場均勢對戰） ===');
for (const mult of [1.15, 1.25, 1.35]) {
  for (const rout of [20, 25, 30]) {
    runBatch(mult, rout, 20261229 + Math.round(mult * 100) + rout);
  }
}
