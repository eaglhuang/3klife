/**
 * TenYearTrialFeedback — 十歲歷練的回饋文字與盤面排版（純邏輯，不依賴 cc）。
 *
 * - 文字全部由引擎回傳的 effects／state 組成，數字一律來自設定檔（ten-year-trial.json），不寫死。
 * - 文案用 TrialTr（key＋{0}{1} 參數）；畫面端把它接到 i18n，查不到時用 TRIAL_COPY_ZH 的繁中後備。
 * - 盤面：格子依序蛇形排列（每列 cols 格，奇數列反向）；tileStyle 給每格的底色與明暗，畫面只負責畫。
 */
import type { TenYearTrialConfig, TrialCellType, TrialRouteId, TrialStat } from './TenYearTrialConfig';
import { TRIAL_STATS } from './TenYearTrialConfig';
import type { TrialActionResult, TrialBranch, TrialEffect, TrialTrackCell } from './TenYearTrialEngine';

export type TrialTr = (key: string, args?: readonly string[]) => string;

/** 把 {0} {1} … 換成參數；缺參數時保留原樣 */
export function trialFormat(template: string, args: readonly string[] = []): string {
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] !== undefined ? args[Number(i)] : m));
}

/** 效果列表 → 一行文字（用於 fx.line 串接） */
function joinParts(parts: readonly string[], tr: TrialTr): string {
    return parts.join(tr('ui.tenYearTrial.list_sep'));
}

function pct(num: number, den: number): number {
    return den > 0 ? Math.round((num / den) * 100) : 0;
}

function treasureName(config: TenYearTrialConfig, path: TrialRouteId, id: string): string {
    const hit = config.paths[path].treasures.find((t) => t.id === id);
    return hit ? hit.name : id;
}

/** 單一效果的文字；eventGamble 不單獨成句（由事件結果統一說明） */
export function describeEffect(config: TenYearTrialConfig, path: TrialRouteId, e: TrialEffect, tr: TrialTr): string | null {
    switch (e.kind) {
        case 'attr':
            return tr('ui.tenYearTrial.fx.attr', [tr(`ui.tenYearTrial.route.${e.route}`), String(e.points)]);
        case 'specialty':
            return tr('ui.tenYearTrial.fx.specialty', [config.specialty.names[e.key] ?? e.key, String(e.points)]);
        case 'treasure':
            return tr('ui.tenYearTrial.fx.treasure', [treasureName(config, path, e.id)]);
        case 'flag':
            return tr('ui.tenYearTrial.fx.flag');
        case 'controlItem': {
            const item = config.controlItems.items.find((it) => it.id === e.id);
            return tr('ui.tenYearTrial.fx.control', [item ? item.name : e.id]);
        }
        case 'refundToken':
            return tr('ui.tenYearTrial.fx.refund');
        case 'bonusRoll':
            return tr('ui.tenYearTrial.fx.bonus');
        case 'trialResult':
            return tr(e.success ? 'ui.tenYearTrial.fx.trial_ok' : 'ui.tenYearTrial.fx.trial_fail', [String(pct(e.checkNumerator, e.denominator))]);
        case 'eventGamble':
            return null;
    }
    return null;
}

export function describeEffects(config: TenYearTrialConfig, path: TrialRouteId, effects: readonly TrialEffect[], tr: TrialTr): string[] {
    const out: string[] = [];
    for (const e of effects) {
        const line = describeEffect(config, path, e, tr);
        if (line) out.push(line);
    }
    return out;
}

/** 抽籤結果：「抽到 4 步，停在寶物格：得到○○」，再附上階段提示 */
export function describeRoll(config: TenYearTrialConfig, path: TrialRouteId, r: TrialActionResult, tr: TrialTr): string[] {
    if (!r.ok || r.roll === undefined || !r.cellType) return [];
    const roll = String(r.roll);
    const lines: string[] = [];
    const effectText = joinParts(describeEffects(config, path, r.effects ?? [], tr), tr);
    if (r.cellType === 'end') {
        lines.push(tr('ui.tenYearTrial.roll.end', [roll]));
    } else {
        const move = tr('ui.tenYearTrial.roll.move', [roll, tr(`ui.tenYearTrial.cell.${r.cellType}`)]);
        lines.push(effectText ? tr('ui.tenYearTrial.fx.line', [move, effectText]) : move);
    }
    const st = r.state;
    if (st.phase === 'event') lines.push(tr('ui.tenYearTrial.roll.hint_event'));
    else if (st.phase === 'fork') lines.push(tr('ui.tenYearTrial.roll.hint_fork'));
    else if (st.phase === 'ending' && r.cellType !== 'end') lines.push(tr('ui.tenYearTrial.roll.limit', [String(config.board.maxTurns)]));
    else if (st.phase === 'ending') lines.push(tr('ui.tenYearTrial.roll.hint_end'));
    return lines;
}

/** 岔路選項：寫出段數與事件搏失敗率（險路用 riskyLoseWeight，穩路用 gambleLoseWeight） */
export function describeForkOption(config: TenYearTrialConfig, branch: TrialBranch, tr: TrialTr): string {
    const risky = branch === 'risky';
    const len = risky ? config.board.fork.riskyLength : config.board.fork.safeLength;
    const lose = risky ? config.event.riskyLoseWeight : config.event.gambleLoseWeight;
    return tr(risky ? 'ui.tenYearTrial.fork.opt_risky' : 'ui.tenYearTrial.fork.opt_safe', [String(len), String(lose)]);
}

export function describeEventOptions(config: TenYearTrialConfig, pendingRisky: boolean, tr: TrialTr): { steady: string; gamble: string; notes: string[] } {
    const ev = config.event;
    const winW = pendingRisky ? ev.riskyWinWeight : ev.gambleWinWeight;
    const loseW = pendingRisky ? ev.riskyLoseWeight : ev.gambleLoseWeight;
    const notes: string[] = [];
    if (pendingRisky) notes.push(tr('ui.tenYearTrial.event.risky_note', [String(loseW)]));
    if (ev.gambleExtraTreasureChancePct > 0) notes.push(tr('ui.tenYearTrial.event.treasure_note', [String(ev.gambleExtraTreasureChancePct)]));
    if (ev.crossRouteChancePct > 0) notes.push(tr('ui.tenYearTrial.event.cross_note', [String(ev.crossRouteChancePct), String(ev.crossRoutePoints)]));
    return {
        steady: tr('ui.tenYearTrial.event.opt_steady', [String(ev.steadyPoints)]),
        gamble: tr('ui.tenYearTrial.event.opt_gamble', [String(winW), String(ev.gambleWinPoints), String(loseW), String(ev.gambleLosePoints)]),
        notes,
    };
}

/** 事件結算：「事件搏成功：統率 +7、得到○○」 */
export function describeEventResult(config: TenYearTrialConfig, path: TrialRouteId, choice: 'steady' | 'gamble', r: TrialActionResult, tr: TrialTr): string[] {
    if (!r.ok) return [];
    const gamble = (r.effects ?? []).find((e): e is Extract<TrialEffect, { kind: 'eventGamble' }> => e.kind === 'eventGamble');
    const prefix = choice === 'steady'
        ? tr('ui.tenYearTrial.fx.steady')
        : tr(gamble && gamble.won ? 'ui.tenYearTrial.fx.gamble_win' : 'ui.tenYearTrial.fx.gamble_lose');
    const parts = describeEffects(config, path, r.effects ?? [], tr);
    return [parts.length ? tr('ui.tenYearTrial.fx.line', [prefix, joinParts(parts, tr)]) : prefix];
}

export function describeEnding(config: TenYearTrialConfig, path: TrialRouteId, index: number, tr: TrialTr): string {
    const opt = config.paths[path].ending.options[index];
    return tr('ui.tenYearTrial.ending.opt', [opt.label, String(opt.points)]);
}

/** 終點結算：「終點：○○，評級 A」＋ 效果；grade 名取自設定檔 */
export function describeEndingResult(config: TenYearTrialConfig, path: TrialRouteId, r: TrialActionResult, tr: TrialTr): string[] {
    if (!r.ok) return [];
    const gradeId = r.state.grade ?? '';
    const grade = config.grades.find((g) => g.id === gradeId);
    const head = tr('ui.tenYearTrial.fx.ending', [config.paths[path].ending.prompt, grade ? grade.name : gradeId]);
    const parts = describeEffects(config, path, r.effects ?? [], tr);
    return parts.length ? [head, joinParts(parts, tr)] : [head];
}

/** 一趟結算後的五維讀值（只讀；缺任何一維回傳 null） */
export function readTrialStatsFrom(stats: object | null | undefined): Record<TrialStat, number> | null {
    if (!stats) return null;
    const out = {} as Record<TrialStat, number>;
    for (const s of TRIAL_STATS) {
        const v = (stats as Record<string, unknown>)[s];
        if (typeof v !== 'number' || !Number.isFinite(v)) return null;
        out[s] = Math.max(0, Math.round(v));
    }
    return out;
}

/** 盤面格位（蛇形）：第 i 格在第幾列、第幾欄 */
export function boardSlot(index: number, cols: number): { row: number; col: number } {
    const row = Math.floor(index / cols);
    const c = index % cols;
    return { row, col: row % 2 === 0 ? c : cols - 1 - c };
}

/** 盤面最多會有幾格：主線 cellsPerPath ＋ 兩處岔路各取較長一段 */
export function boardMaxCells(config: TenYearTrialConfig): number {
    return config.board.cellsPerPath + 2 * Math.max(config.board.fork.riskyLength, config.board.fork.safeLength);
}

const TYPE_FILL: Readonly<Record<TrialCellType, string>> = {
    start: '#5C6B73', attr: '#4F8F6B', event: '#4B7BB5', treasure: '#C9A227', trial: '#8E5CA8',
    noble: '#B86A8A', chance: '#3FA7A0', fork: '#7A7A7A', scenery: '#A9B7A0', end: '#2F3E46',
};
const BRANCH_FILL: Readonly<Record<TrialBranch, string>> = { risky: '#B0413E', safe: '#3A6E8F' };

export interface TrialTileStyle { fill: string; alpha: number; current: boolean }

/** 每格的底色與明暗：已走過的變暗（alpha 0.35），目前位置標 current，岔路段用險紅／穩藍 */
export function tileStyle(cell: TrialTrackCell, index: number, pos: number): TrialTileStyle {
    const fill = cell.branch ? BRANCH_FILL[cell.branch] : TYPE_FILL[cell.type];
    return { fill, alpha: index < pos ? 0.35 : 1, current: index === pos };
}
