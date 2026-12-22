/**
 * L. 大地圖勢力經濟與外交數值模型 — 14 國勢力 × 40 季（10 年）推演腳本
 * 對齊既有定案：14 國、諸侯出兵門檻 0.75（暫定）
 * 執行方式：node tools_node/sim-world-diplomacy-model.js
 */

const NUM_FACTIONS = 14;
const NUM_QUARTERS = 40;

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

function run() {
  const rng = createRng(20261228);
  // 初始化 14 國（規模 1~5 城、初期金/糧/兵力）
  const factions = Array.from({ length: NUM_FACTIONS }, (_, i) => {
    const cities = i < 3 ? 4 : i < 7 ? 2 : 1; // 魏蜀吳大國 vs 中小諸侯
    return {
      id: `F${String(i + 1).padStart(2, '0')}`,
      cities,
      gold: cities * 1200,
      grain: cities * 1500,
      troops: cities * 3000,
      alive: true,
    };
  });

  // 邦交矩陣（-100..+100）
  const rel = Array.from({ length: NUM_FACTIONS }, () =>
    Array.from({ length: NUM_FACTIONS }, () => Math.floor((rng() - 0.5) * 60))
  );

  let warsDeclared = 0;
  let alliancesFormed = 0;
  let citiesConquered = 0;

  for (let q = 1; q <= NUM_QUARTERS; q++) {
    // 1. 季度經濟結算（稅收、糧產、軍費維護）
    for (const f of factions) {
      if (!f.alive) continue;
      const taxGold = f.cities * 380;
      const harvestGrain = f.cities * (q % 4 === 3 ? 850 : 520); // 秋收加權
      const upkeepGold = f.troops * 0.06;
      const upkeepGrain = f.troops * 0.05;

      f.gold = Math.max(0, f.gold + taxGold - upkeepGold);
      f.grain = Math.max(0, f.grain + harvestGrain - upkeepGrain);

      // 徵兵（有餘糧與餘金時）
      if (f.gold > 600 && f.grain > 800 && f.troops < f.cities * 5000) {
        const recruit = Math.min(600, f.cities * 5000 - f.troops);
        f.troops += recruit;
        f.gold -= recruit * 0.35;
        f.grain -= recruit * 0.40;
      }
    }

    // 2. 外交與出兵判定（出兵門檻 0.75：勝算指數 >= 0.75 才宣戰出兵）
    for (let i = 0; i < NUM_FACTIONS; i++) {
      const a = factions[i];
      if (!a.alive || a.grain < 600) continue;

      // 主動掃描所有存活勢力，挑出最優出兵目標（不再盲目隨機挑）
      const targets = factions.map((x, idx) => ({ x, idx })).filter((o) => o.idx !== i && o.x.alive);
      if (targets.length === 0) break;

      let bestTarget = null;
      let bestScore = -1;
      for (const t of targets) {
        const b = t.x;
        rel[i][t.idx] = clamp(rel[i][t.idx] + Math.floor((rng() - 0.52) * 8), -100, 100);
        rel[t.idx][i] = rel[i][t.idx];
        if (rel[i][t.idx] >= 50 && rng() < 0.04) {
          alliancesFormed++;
          rel[i][t.idx] = clamp(rel[i][t.idx] + 8, -100, 100);
          rel[t.idx][i] = rel[i][t.idx];
          continue;
        }
        const troopRatio = clamp(a.troops / Math.max(1, a.troops + b.troops), 0, 1);
        const hostility = clamp((20 - rel[i][t.idx]) / 120, 0, 1);
        const grainReady = clamp(a.grain / (a.cities * 900), 0, 1);
        const score = 0.55 * troopRatio + 0.25 * hostility + 0.20 * grainReady;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = t;
        }
      }

      if (bestTarget && bestScore >= 0.75 && rng() < 0.35) {
        const t = bestTarget;
        const b = t.x;
        warsDeclared++;
        rel[i][t.idx] = clamp(rel[i][t.idx] - 35, -100, 100);
        rel[t.idx][i] = rel[i][t.idx];
        // 簡化戰損與奪城
        const aLoss = Math.round(b.troops * 0.18);
        const bLoss = Math.round(a.troops * 0.22);
        a.troops = Math.max(200, a.troops - aLoss);
        b.troops = Math.max(0, b.troops - bLoss);
        a.grain = Math.max(0, a.grain - 350);

        if (a.troops > b.troops * 1.15 && rng() < 0.55) {
          citiesConquered++;
          a.cities += 1;
          b.cities -= 1;
          if (b.cities <= 0) b.alive = false;
        }
      }
    }
  }

  const aliveFactions = factions.filter((f) => f.alive);
  const maxCities = Math.max(...aliveFactions.map((f) => f.cities));
  console.log('=== 大地圖 14 國 × 40 季（10 年）推演結果 ===');
  console.log(`存活勢力數: ${aliveFactions.length} / ${NUM_FACTIONS} | 最大勢力城池數: ${maxCities}`);
  console.log(`累計宣戰: ${warsDeclared} 次 | 奪城: ${citiesConquered} 次 | 結盟: ${alliancesFormed} 次`);
  console.log('前 5 強勢力:', aliveFactions.sort((a, b) => b.cities - a.cities).slice(0, 5).map((f) => `${f.id}(${f.cities}城,兵${Math.round(f.troops)})`).join(', '));
}

run();
