/**
 * 《學府改版數值平衡與蒙地卡羅試算腳本》（配套 doc_spec_1756 / doc_spec_1757 / doc_spec_1758）
 * 驗證項目：
 * 1. 三種卡組（R/SR 平民、SSR 標準、頂配 SSR + 客座臨時教官）各 1,000 局 36 回合培育模擬
 * 2. 乘法彩圈單回合最高爆發、彩圈觸發次數分布、最終五維總分中位數/P90、S/A/B 評級分布
 * 3. 六種狀態池觸發頻率、醫館治療回合數、硬賭 >=30% 失敗率之大翻車率
 * 4. 客座臨時教官「友好度 × 禮物匹配」邀請成功率矩陣與單局邊際收益
 * 嚴格規則：不修改 assets/ 內任何程式碼或 JSON；零台詞；確定性 RNG 可重現。
 * 執行方式：node tools_node/sim-academy-v2-balance.js
 */

const fs = require('fs');
const path = require('path');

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

function failureRateForVigor(vigor) {
  if (vigor > 70) return 0;
  if (vigor >= 30) return 0.01 + ((70 - vigor) / 40) * 0.14;
  return 0.2 + ((30 - Math.max(0, vigor)) / 30) * 0.4;
}

const STATS = ['str', 'lea', 'int', 'pol', 'cha'];
const SECONDARY = { str: 'lea', lea: 'str', int: 'pol', pol: 'cha', cha: 'int' };

// 3 種模擬卡組（每組 6 張卡；頂配組額外帶 1 張客座臨時教官卡）
const PROFILES = [
  {
    id: 'F2P_R_SR',
    name: '平民卡組（R/SR 混搭）',
    cards: [
      { rarity: 'SR', specialty: 'str', specialtyRate: 0.34, rainbowMul: 1.28, trainBoost: 0.22 },
      { rarity: 'SR', specialty: 'str', specialtyRate: 0.34, rainbowMul: 1.28, trainBoost: 0.22 },
      { rarity: 'R',  specialty: 'lea', specialtyRate: 0.28, rainbowMul: 1.20, trainBoost: 0.15 },
      { rarity: 'R',  specialty: 'int', specialtyRate: 0.28, rainbowMul: 1.20, trainBoost: 0.15 },
      { rarity: 'SR', specialty: 'pol', specialtyRate: 0.34, rainbowMul: 1.28, trainBoost: 0.22 },
      { rarity: 'R',  specialty: 'cha', specialtyRate: 0.28, rainbowMul: 1.20, trainBoost: 0.15 },
    ],
    guest: null,
  },
  {
    id: 'STANDARD_SSR',
    name: '標準卡組（4 SSR + 2 SR）',
    cards: [
      { rarity: 'SSR', specialty: 'str', specialtyRate: 0.42, rainbowMul: 1.35, trainBoost: 0.32 },
      { rarity: 'SSR', specialty: 'str', specialtyRate: 0.42, rainbowMul: 1.35, trainBoost: 0.32 },
      { rarity: 'SSR', specialty: 'str', specialtyRate: 0.42, rainbowMul: 1.35, trainBoost: 0.32 },
      { rarity: 'SSR', specialty: 'lea', specialtyRate: 0.42, rainbowMul: 1.35, trainBoost: 0.32 },
      { rarity: 'SR',  specialty: 'int', specialtyRate: 0.34, rainbowMul: 1.28, trainBoost: 0.22 },
      { rarity: 'SR',  specialty: 'cha', specialtyRate: 0.34, rainbowMul: 1.28, trainBoost: 0.22 },
    ],
    guest: null,
  },
  {
    id: 'WHALE_SSR_PLUS_GUEST',
    name: '頂配卡組（4 滿破 SSR + 2 SSR + 客座臨時教官）',
    cards: [
      { rarity: 'SSR_MAX', specialty: 'str', specialtyRate: 0.48, rainbowMul: 1.45, trainBoost: 0.36 },
      { rarity: 'SSR_MAX', specialty: 'str', specialtyRate: 0.48, rainbowMul: 1.45, trainBoost: 0.36 },
      { rarity: 'SSR_MAX', specialty: 'str', specialtyRate: 0.48, rainbowMul: 1.45, trainBoost: 0.36 },
      { rarity: 'SSR_MAX', specialty: 'lea', specialtyRate: 0.48, rainbowMul: 1.45, trainBoost: 0.36 },
      { rarity: 'SSR',     specialty: 'int', specialtyRate: 0.42, rainbowMul: 1.35, trainBoost: 0.32 },
      { rarity: 'SSR',     specialty: 'cha', specialtyRate: 0.42, rainbowMul: 1.35, trainBoost: 0.32 },
    ],
    guest: {
      rarity: 'SSR',
      specialties: ['str', 'lea'],
      specialtyRate: 0.46,
      rainbowMul: 1.40,
      trainBoost: 0.32,
      energyCostMul: 0.70, // 如華佗類減耗或客座特殊被動
    },
  },
];

function simulateProfile(profile, runs = 1000, baseSeed = 20261235) {
  const rng = createRng(baseSeed);
  const totals = [];
  const maxSingleGains = [];
  let sumRainbows = 0;
  let sumMultiRainbows = 0; // >=2 彩圈同時亮
  let sumTriplePlus = 0;    // >=3 彩圈狂暴
  let sumStatuses = 0;
  let sumInfirmaryTurns = 0;
  let sumSevereFails = 0;
  let sumMinorFails = 0;
  let sumSkips = 0;
  let gradeS = 0, gradeA = 0, gradeB = 0, gradeC = 0;

  for (let r = 0; r < runs; r++) {
    const stats = { str: 60, lea: 55, int: 55, pol: 50, cha: 50 }; // 入學初始合計 270
    const facLv = { str: 1, lea: 1, int: 1, pol: 1, cha: 1 };
    const facCount = { str: 0, lea: 0, int: 0, pol: 0, cha: 0 };
    let energy = 100;
    let mood = 3; // 1~5 (3=普通, 5=絕佳)
    const statuses = new Set();
    let maxGainThisRun = 0;
    let runRainbows = 0;

    // 羈絆初始化（客座卡投其所好起跳 55，一般卡起跳 35）
    const roster = profile.cards.map((c, idx) => ({ ...c, id: `c${idx}`, bond: 35, specialties: [c.specialty] }));
    if (profile.guest) {
      roster.push({ ...profile.guest, id: 'guest', bond: 55, isGuest: true });
    }

    for (let turn = 1; turn <= 36; turn++) {
      const isCampOrFestival = (turn >= 19 && turn <= 22) || (turn >= 28 && turn <= 31); // 夏訓 & 桂月全 Lv5

      // 1. 回合初狀態（挑燈失眠）
      if (statuses.has('ST_INSOMNIA')) {
        energy = clamp(energy - 8, 0, 100);
        if (rng() < 0.20) mood = clamp(mood - 1, 1, 5);
      }

      // 2. 決策：若有 >=1 個嚴重負面狀態且不是正在爆多彩圈，去醫館治療
      // 先擲本回合五課站位
      const stations = {};
      for (const s of STATS) stations[s] = { mentors: [], rainbowCount: 0, rainbowMul: 1, boostSum: 0, hasGuestCare: false };

      for (const m of roster) {
        if (rng() < 0.10) continue; // 10% 缺席
        let chosenStat;
        if (rng() < m.specialtyRate) {
          chosenStat = m.specialties[Math.floor(rng() * m.specialties.length)];
        } else {
          chosenStat = STATS[Math.floor(rng() * STATS.length)];
        }
        const st = stations[chosenStat];
        if (st.mentors.length >= 5) continue;
        const isSpec = m.specialties.includes(chosenStat);
        const isRainbow = isSpec && (m.bond >= 80 || (turn === 5 && runRainbows === 0));
        st.mentors.push({ m, isSpec, isRainbow });
        st.boostSum += isSpec ? m.trainBoost : m.trainBoost * 0.5;
        if (isRainbow) {
          st.rainbowCount += 1;
          st.rainbowMul = Math.min(3.5, st.rainbowMul * m.rainbowMul);
        }
        if (m.isGuest && m.energyCostMul) st.hasGuestCare = true;
      }

      // 挑最佳課程（以「實際未溢出上限」的預覽收益排序，模擬真實玩家不會對已 250 滿值屬性硬按）
      let bestStat = 'str';
      let bestScore = -1;
      let bestEffective = -1;
      for (const s of STATS) {
        const st = stations[s];
        const lv = isCampOrFestival ? 5 : facLv[s];
        const facMul = 1 + (lv - 1) * 0.12;
        const synMul = 1 + Math.min(0.5, Math.max(0, st.mentors.length - 1) * 0.10);
        const moodMul = 0.85 + mood * 0.05; // 1→0.90, 3→1.00, 5→1.10
        const statusMul = (statuses.has('ST_OVERWEIGHT') && (s === 'str' || s === 'lea')) ? 0.70 : 1.0;
        // 校準後 BaseGain = 6（壓低平庸回合為 +6~+10，放大 3~4 彩圈乘法狂暴至 +55~+85）
        const rawMain = 6 * facMul * (1 + Math.min(1.0, st.boostSum)) * synMul * st.rainbowMul * moodMul * statusMul;
        const secStat = SECONDARY[s];
        const effMain = Math.min(rawMain, Math.max(0, 250 - stats[s]));
        const effSec = Math.min(rawMain * 0.35, Math.max(0, 250 - stats[secStat]));
        const effective = effMain + effSec;
        if (effective > bestEffective) {
          bestEffective = effective;
          bestScore = rawMain;
          bestStat = s;
        }
      }
      const bestSt = stations[bestStat];

      // 醫館治療決策（若非三彩狂暴且有負面狀態，進醫館）
      const hasNeg = ['ST_OVERWEIGHT', 'ST_INSOMNIA', 'ST_MIGRAINE', 'ST_SLACKING', 'ST_CLUMSY'].some((k) => statuses.has(k));
      if (hasNeg && bestSt.rainbowCount < 3) {
        statuses.delete('ST_OVERWEIGHT');
        statuses.delete('ST_INSOMNIA');
        statuses.delete('ST_MIGRAINE');
        statuses.delete('ST_SLACKING');
        statuses.delete('ST_CLUMSY');
        energy = clamp(energy + 20, 0, 100);
        if (!statuses.has('ST_MIGRAINE')) mood = clamp(mood + 1, 1, 5);
        sumInfirmaryTurns++;
        continue;
      }

      // 體力管理：平常 <38 休息；雙彩時只要精力 >=22 就敢賭；三彩狂暴時精力 >=12 就敢硬賭！
      const gambleFloor = bestSt.rainbowCount >= 3 ? 12 : (bestSt.rainbowCount === 2 ? 22 : 38);
      if (energy < gambleFloor) {
        energy = clamp(energy + 50, 0, 100);
        // 休息 12% 機率睡不好掛挑燈失眠
        if (rng() < 0.12 && !statuses.has('ST_INSOMNIA')) {
          statuses.add('ST_INSOMNIA');
          sumStatuses++;
        }
        continue;
      }

      // 3. 執行訓練
      const baseCost = 16 + Math.floor(rng() * 7); // 16~22
      const finalCost = bestSt.hasGuestCare ? Math.round(baseCost * 0.7) : baseCost;

      // 心猿意馬翹課判定
      if (statuses.has('ST_SLACKING') && rng() < 0.25) {
        sumSkips++;
        continue;
      }

      // 計算失敗率
      let failRate = failureRateForVigor(energy);
      if (statuses.has('ST_CLUMSY')) failRate += 0.08;
      if (statuses.has('ST_IN_ZONE')) failRate -= 0.05;
      failRate = clamp(failRate, 0, 0.95);

      const failed = failRate > 0 && rng() < failRate;
      energy = clamp(energy - finalCost, 0, 100);

      if (failed) {
        if (failRate >= 0.30) {
          // 大翻車
          sumSevereFails++;
          const pen = energy < 15 ? 10 : 5;
          stats[bestStat] = Math.max(10, stats[bestStat] - pen);
          mood = clamp(mood - 2, 1, 5);
          statuses.delete('ST_IN_ZONE');
          if (rng() < 0.80 && !statuses.has('ST_CLUMSY')) {
            statuses.add('ST_CLUMSY');
            sumStatuses++;
          }
        } else {
          // 小失手
          sumMinorFails++;
          mood = clamp(mood - 1, 1, 5);
          if (rng() < 0.30 && !statuses.has('ST_CLUMSY')) {
            statuses.add('ST_CLUMSY');
            sumStatuses++;
          }
        }
      } else {
        // 成功結算主屬性 + 副屬性（35%）
        const mainGain = Math.round(bestScore);
        const secStat = SECONDARY[bestStat];
        const secGain = Math.round(mainGain * 0.35);
        stats[bestStat] = Math.min(250, stats[bestStat] + mainGain);
        stats[secStat] = Math.min(250, stats[secStat] + secGain);
        if (mainGain > maxGainThisRun) maxGainThisRun = mainGain;

        if (bestSt.rainbowCount > 0) {
          runRainbows++;
          sumRainbows++;
          if (bestSt.rainbowCount >= 2) sumMultiRainbows++;
          if (bestSt.rainbowCount >= 3) sumTriplePlus++;
        }

        // 設施升級（每練 4 次升 1 級，上限 Lv5）
        facCount[bestStat]++;
        if (facCount[bestStat] % 4 === 0 && facLv[bestStat] < 5) facLv[bestStat]++;

        // 教官羈絆上升
        for (const item of bestSt.mentors) {
          item.m.bond = Math.min(100, item.m.bond + (item.isSpec ? 12 : 8));
        }

        // 偶發日常事件（約每季有機率觸發食堂發福/頭風/漸入佳境）
        const evtRoll = rng();
        if (evtRoll < 0.025 && !statuses.has('ST_OVERWEIGHT')) {
          statuses.add('ST_OVERWEIGHT');
          sumStatuses++;
        } else if (evtRoll < 0.045 && !statuses.has('ST_MIGRAINE')) {
          statuses.add('ST_MIGRAINE');
          sumStatuses++;
        } else if (evtRoll < 0.060 && mood <= 2 && !statuses.has('ST_SLACKING')) {
          statuses.add('ST_SLACKING');
          sumStatuses++;
        } else if (evtRoll > 0.965 && !statuses.has('ST_IN_ZONE')) {
          statuses.add('ST_IN_ZONE');
        } else if (evtRoll > 0.85 && !statuses.has('ST_MIGRAINE')) {
          mood = clamp(mood + 1, 1, 5);
        }
      }
    }

    const total = STATS.reduce((acc, s) => acc + stats[s], 0);
    totals.push(total);
    maxSingleGains.push(maxGainThisRun);
    if (total >= 641) gradeS++;
    else if (total >= 609) gradeA++;
    else if (total >= 574) gradeB++;
    else gradeC++;
  }

  totals.sort((a, b) => a - b);
  maxSingleGains.sort((a, b) => a - b);
  const pct = (arr, p) => arr[Math.floor((arr.length - 1) * p)];

  return {
    profileId: profile.id,
    name: profile.name,
    runs,
    totalStat: {
      median: pct(totals, 0.50),
      p90: pct(totals, 0.90),
      max: totals[totals.length - 1],
    },
    maxSingleTurnGain: {
      median: pct(maxSingleGains, 0.50),
      p90: pct(maxSingleGains, 0.90),
      max: maxSingleGains[maxSingleGains.length - 1],
    },
    avgPerRun: {
      rainbowTurns: Number((sumRainbows / runs).toFixed(2)),
      multiRainbowTurns: Number((sumMultiRainbows / runs).toFixed(2)),
      triplePlusTurns: Number((sumTriplePlus / runs).toFixed(2)),
      negativeStatusesInflicted: Number((sumStatuses / runs).toFixed(2)),
      infirmaryTurns: Number((sumInfirmaryTurns / runs).toFixed(2)),
      minorFails: Number((sumMinorFails / runs).toFixed(2)),
      severeFails: Number((sumSevereFails / runs).toFixed(2)),
      slackingSkips: Number((sumSkips / runs).toFixed(2)),
    },
    gradeDistributionPct: {
      S_ge641: Number(((gradeS / runs) * 100).toFixed(1)),
      A_609_640: Number(((gradeA / runs) * 100).toFixed(1)),
      B_574_608: Number(((gradeB / runs) * 100).toFixed(1)),
      C_lt574: Number(((gradeC / runs) * 100).toFixed(1)),
    },
  };
}

// 客座臨時教官邀請成功率矩陣（主公魅力預設 500 → +5%）
function buildGuestInviteMatrix() {
  const affinities = [60, 70, 80, 90, 100];
  const gifts = { FAVORITE: 0.30, NORMAL: 0.10, DISLIKE: -0.15 };
  const rows = [];
  for (const aff of affinities) {
    const row = { affinity: aff };
    for (const [gKey, gBonus] of Object.entries(gifts)) {
      const p = clamp(0.15 + ((aff - 60) / 10) * 0.12 + gBonus + 0.05, 0.05, 0.95);
      row[gKey] = Math.round(p * 100);
    }
    rows.push(row);
  }
  return rows;
}

const results = PROFILES.map((p, idx) => simulateProfile(p, 1000, 20261235 + idx * 997));
const guestMatrix = buildGuestInviteMatrix();

const outPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'academy-v2-balance-sim.json');
fs.writeFileSync(outPath, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  runsPerProfile: 1000,
  results,
  guestInviteMatrixPct: guestMatrix,
}, null, 2) + '\n', 'utf8');

console.log('OK:', outPath);
console.log(JSON.stringify(results, null, 2));
console.log('GUEST MATRIX (%):', JSON.stringify(guestMatrix));
