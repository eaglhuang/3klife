/**
 * 出巡連續關卡流程（第二批・一之 2）
 * 純邏輯模組，零外部相依，不接畫面、不碰存檔。
 *
 * 功能：
 * - 使用固定種子 PRNG 執行 5 站連續出巡。
 * - 支援每站分支選擇（前進／調查／安全繞行／第 4 站撤退）。
 * - 累計士氣、線索與狀態，最後依結果回傳最終驚喜結局或撤退紀錄。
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
    stamina: 3, // 3 段體力，非戰鬥數值僅作流程狀態
    history: [],
    status: 'IN_PROGRESS', // IN_PROGRESS | COMPLETED | RETREATED | EXHAUSTED
    endingCode: null,
  };
}

/**
 * 決定某一站可選動作（第 4 站額外提供撤退）
 * @param {object} state
 * @returns {string[]}
 */
function getAvailableChoices(state) {
  if (state.status !== 'IN_PROGRESS') return [];
  if (state.stop === 4) {
    return ['INVESTIGATE', 'SAFE', 'RETREAT'];
  }
  if (state.stop === 5) {
    return ['CLAIM_ENDING'];
  }
  return ['INVESTIGATE', 'SAFE'];
}

/**
 * 推進單一站點，回傳新的不可變狀態物件
 * @param {object} state
 * @param {'INVESTIGATE'|'SAFE'|'RETREAT'|'CLAIM_ENDING'} choice
 * @param {() => number} rng
 */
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
    next.history.push({ stop: state.stop, choice, note: '主動撤退' });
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
    // 調查有機會多拿線索，也可能耗損體力
    if (roll >= 0.3) {
      next.clues += 1;
      next.history.push({ stop: state.stop, choice, note: '取得線索' });
    } else {
      next.stamina -= 1;
      next.history.push({ stop: state.stop, choice, note: '遇阻耗力' });
    }
  } else {
    // 安全路線穩定前進，偶爾也有意外收穫
    if (roll >= 0.78) {
      next.clues += 1;
      next.history.push({ stop: state.stop, choice, note: '穩健拾獲線索' });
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
  return next;
}

/**
 * 執行 1000 次出巡模擬並回傳結局分布
 * @param {number} iterations
 * @param {number} seed
 */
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
      let pick = options[0];
      if (options.includes('CLAIM_ENDING')) {
        pick = 'CLAIM_ENDING';
      } else if (options.includes('RETREAT') && st.stamina === 1 && rng() < 0.55) {
        pick = 'RETREAT';
      } else {
        pick = rng() < 0.62 ? 'INVESTIGATE' : 'SAFE';
      }
      st = stepOuting(st, pick, rng);
    }
    endingCounts[st.endingCode]++;
    statusCounts[st.status]++;
  }

  return { iterations, seed, statusCounts, endingCounts };
}

module.exports = {
  startOutingRun,
  getAvailableChoices,
  stepOuting,
  simulateOutingDistribution,
};
