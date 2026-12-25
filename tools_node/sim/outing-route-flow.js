/**
 * 出巡連續關卡流程（第二批・一之 2，風險調校版）
 * 目標平衡：完成約 75%、主動撤退約 18%、力竭約 7%。
 * 讓玩家從第 3 站就看得見風險提示並能決定要硬闖還是撤退。
 */

'use strict';

const { createRng } = require('./help-request-flow');

/** 建立一條新出巡行程狀態 */
function startOutingRun(routeId, seed = 20261226) {
  return {
    routeId,
    seed,
    stop: 1,
    clues: 0,
    stamina: 2, // 2 段體力，讓風險抉擇在第 3 站就明確有感
    riskLevel: 'LOW', // LOW | MID | HIGH
    history: [],
    status: 'IN_PROGRESS', // IN_PROGRESS | COMPLETED | RETREATED | EXHAUSTED
    endingCode: null,
  };
}

/** 決定某一站可選動作（第 3、4 站皆可主動撤退） */
function getAvailableChoices(state) {
  if (state.status !== 'IN_PROGRESS') return [];
  if (state.stop === 3 || state.stop === 4) {
    return ['INVESTIGATE', 'SAFE', 'RETREAT'];
  }
  if (state.stop === 5) {
    return ['CLAIM_ENDING'];
  }
  return ['INVESTIGATE', 'SAFE'];
}

/** 更新下一站風險提示等級，幫助玩家判斷進退 */
function computeRiskLevel(stamina, stop) {
  if (stamina <= 1 && stop >= 3) return 'HIGH';
  if (stamina <= 1 || stop >= 3) return 'MID';
  return 'LOW';
}

/** 推進單一站點，回傳新的不可變狀態物件 */
function stepOuting(state, choice, rng) {
  const allowed = getAvailableChoices(state);
  if (!allowed.includes(choice)) {
    throw new Error(`站點 ${state.stop} 狀態 ${state.status} 不允許選擇 ${choice}`);
  }

  const next = {
    ...state,
    history: [...state.history],
  };

  if (choice === 'RETREAT') {
    next.status = 'RETREATED';
    next.endingCode = next.clues >= 2 ? 'SAFE_RETURN_WITH_CLUES' : 'SAFE_RETURN';
    next.history.push({ stop: state.stop, choice, note: '第' + state.stop + '站主動撤退' });
    return next;
  }

  if (choice === 'CLAIM_ENDING') {
    next.status = 'COMPLETED';
    if (next.clues >= 3) next.endingCode = 'HIDDEN_SURPRISE';
    else if (next.clues >= 1) next.endingCode = 'GOOD_SURPRISE';
    else next.endingCode = 'PEACEFUL_FINISH';
    next.history.push({ stop: state.stop, choice, note: next.endingCode });
    return next;
  }

  const roll = rng();
  if (choice === 'INVESTIGATE') {
    // 硬闖／調查有明確風險：約 25% 遇阻耗力
    if (roll >= 0.25) {
      next.clues += 1;
      next.history.push({ stop: state.stop, choice, note: '取得關鍵線索' });
    } else {
      next.stamina -= 1;
      next.history.push({ stop: state.stop, choice, note: '硬闖遇阻耗力' });
    }
  } else {
    // 安全路線也有小機率意外耗力（約 6%），避免零風險無腦點
    if (roll >= 0.78) {
      next.clues += 1;
      next.history.push({ stop: state.stop, choice, note: '穩健拾獲線索' });
    } else if (roll < 0.06) {
      next.stamina -= 1;
      next.history.push({ stop: state.stop, choice, note: '天氣變化消耗體力' });
    } else {
      next.history.push({ stop: state.stop, choice, note: '平安通過' });
    }
  }

  if (next.stamina <= 0) {
    next.status = 'EXHAUSTED';
    next.endingCode = 'EARLY_RETURN_TIRED';
    return next;
  }

  next.stop += 1;
  next.riskLevel = computeRiskLevel(next.stamina, next.stop);
  return next;
}

/** 模擬 1000 次出巡與連續 20 次看到幾種結局 */
function simulateOutingDistribution(iterations = 1000, seed = 20261226) {
  const rng = createRng(seed);
  const endingCounts = {
    HIDDEN_SURPRISE: 0,
    GOOD_SURPRISE: 0,
    PEACEFUL_FINISH: 0,
    SAFE_RETURN_WITH_CLUES: 0,
    SAFE_RETURN: 0,
    EARLY_RETURN_TIRED: 0,
  };
  const statusCounts = { COMPLETED: 0, RETREATED: 0, EXHAUSTED: 0 };

  for (let i = 0; i < iterations; i++) {
    let st = startOutingRun(`rt_${String((i % 10) + 1).padStart(2, '0')}`, seed + i);
    while (st.status === 'IN_PROGRESS') {
      const options = getAvailableChoices(st);
      let pick;
      if (options.includes('CLAIM_ENDING')) {
        pick = 'CLAIM_ENDING';
      } else if (options.includes('RETREAT') && st.riskLevel === 'HIGH' && rng() < 0.33) {
        pick = 'RETREAT';
      } else {
        // 第 3 站高風險時多數玩家會傾向安全或撤退，健康玩家仍會硬闖
        const investigateProb = st.riskLevel === 'HIGH' ? 0.25 : 0.62;
        pick = rng() < investigateProb ? 'INVESTIGATE' : 'SAFE';
      }
      st = stepOuting(st, pick, rng);
    }
    endingCounts[st.endingCode]++;
    statusCounts[st.status]++;
  }

  // 連續玩 20 次看到幾種不同結局（50 輪平均）
  const sRng = createRng(seed + 999);
  let totalUniqueEndings = 0;
  const rounds = 50;
  for (let r = 0; r < rounds; r++) {
    const seen = new Set();
    for (let k = 0; k < 20; k++) {
      let st = startOutingRun(`rt_${String((k % 10) + 1).padStart(2, '0')}`, seed + r * 30 + k);
      while (st.status === 'IN_PROGRESS') {
        const options = getAvailableChoices(st);
        let pick;
        if (options.includes('CLAIM_ENDING')) pick = 'CLAIM_ENDING';
        else if (options.includes('RETREAT') && st.riskLevel === 'HIGH' && sRng() < 0.33) pick = 'RETREAT';
        else pick = sRng() < (st.riskLevel === 'HIGH' ? 0.25 : 0.62) ? 'INVESTIGATE' : 'SAFE';
        st = stepOuting(st, pick, sRng);
      }
      seen.add(st.endingCode);
    }
    totalUniqueEndings += seen.size;
  }

  return {
    iterations,
    seed,
    statusCounts,
    endingCounts,
    avgUniqueEndingsIn20: Number((totalUniqueEndings / rounds).toFixed(2)),
  };
}

module.exports = {
  startOutingRun,
  getAvailableChoices,
  computeRiskLevel,
  stepOuting,
  simulateOutingDistribution,
};
