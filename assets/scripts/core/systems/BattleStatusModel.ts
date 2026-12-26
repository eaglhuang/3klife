// @spec-source → 戰況下拉三段規格 1226（1227-b）
/**
 * BattleStatusModel — 手機「戰況」下拉要寫什麼（純邏輯，不依賴 cc）。
 *
 * 輸贏文字照 BattleVictoryResolver 的判定出：敵城歸零或敵將陣亡就贏；回合打完看 outcome；
 * 有敵營格的關卡，回合結束時我方站在上面也贏。
 *
 * Unity 對照：給面板用的 Presenter。
 */
import { TIME_LIMIT_NOTICE_TURNS } from './TimeLimitNotice';

export type StatusTr = (key: string, fallback: string, ...args: (string | number)[]) => string;

export interface BattleStatusRules {
    turn: number;
    limit: number;
    /** 回合打完時判誰贏：'enemy-win'／'player-win'／'by-damage' */
    outcome: string;
    campCapture: boolean;
    hasFoeGeneral: boolean;
}

export interface BattleStatusGoal {
    name: string;
    silver: number;
    state: 'met' | 'unmet' | 'failed';
    /** 第二目標（沒有賞銀） */
    aim: boolean;
    claimed: boolean;
}

export interface BattleStatusWin {
    title: string;
    /** 敵城敵將之外的贏法 */
    note: string;
    deadline: { text: string; urgent: boolean };
}

export function battleStatusWin(rules: BattleStatusRules, tr: StatusTr): BattleStatusWin {
    const { turn, limit, outcome } = rules;
    const notes: string[] = [];
    if (rules.campCapture) notes.push(tr('battle.status.win_camp', '回合結束時站上敵營也算贏'));
    if (outcome === 'player-win' && limit > 0) notes.push(tr('battle.status.win_hold', '撐過第 {0} 回合也算贏', limit));
    const title = rules.hasFoeGeneral
        ? tr('battle.timelimit.goal', '打下任一個就贏')
        : tr('battle.status.win_city', '打下敵城就贏');
    let text = tr('battle.status.lose_base', '主將倒下或我城被破就輸');
    let urgent = false;
    if (limit > 0 && outcome === 'enemy-win') {
        const left = Math.max(1, limit - turn + 1);
        urgent = left <= TIME_LIMIT_NOTICE_TURNS;
        text = !urgent ? tr('battle.status.lose_at', '第 {0} 回合打完還沒贏就輸', limit)
            : left === 1 ? tr('battle.status.lose_last', '最後一回合，沒打贏就輸')
                : tr('battle.status.lose_left', '剩 {0} 回合，沒打贏就輸', left);
    } else if (limit > 0 && outcome === 'by-damage') {
        text = tr('battle.status.by_damage', '第 {0} 回合打完未分勝負就比戰果', limit);
    }
    return { title, note: notes.join('　'), deadline: { text, urgent } };
}

/** 主頁最多列 max 項（有賞銀的排前面），其餘放「更多」 */
export function splitStatusGoals(goals: readonly BattleStatusGoal[], max: number): { shown: BattleStatusGoal[]; rest: BattleStatusGoal[] } {
    const sorted = [...goals.filter((g) => !g.aim), ...goals.filter((g) => g.aim)];
    const n = Math.max(0, max);
    return { shown: sorted.slice(0, n), rest: sorted.slice(n) };
}
