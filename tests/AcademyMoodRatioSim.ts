/**
 * AcademyMoodRatioSim — 五段心情占比與平均屬性差量測（P1 對準用，可重跑）。
 *
 * 兩種玩法各跑 SEEDS 組種子 × SETS 組（預設 200 × 3，三組合併）、36 回合：
 *   (a) 常外出：每 2 回合外出一次（能外出就外出）；(b) 少外出：每季（9 回合）第一回合才外出一次。
 * 其餘動作相同：精力不足就休息，否則訓練最低的一科。每回合結算後記一次心情段位。
 * 對照組：關閉五段開關（舊三段），同種子同玩法，比較結業五維總和平均差。
 *
 * 目標（總PM 12/23）：好＋極好 35±10、普通 35±10、差＋極差 30±10（%）；平均屬性差在舊三段 ±1.5% 內。
 * 用法：npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/AcademyMoodRatioSim.ts
 * 環境變數：SEEDS（每組種子數，預設 200）、SETS（組數，預設 3）。檔名不是 *.test.ts，不會被 run-cli 自動執行。
 */
import { enroll, simStarts, BOND_OF } from './AcademyPlaySim';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_TUNING, resolveAcademyAction, AcademyActionError } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_MOOD_STAGES, moodStageOf } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { ACADEMY_STAT_KEYS, type AcademyActionPayload, type AcademyStateSnapshot, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

export type OutingStyle = 'often' | 'seldom';
const SEASON = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
const MAX_STEPS = 600;

export interface MoodRunResult { stageTurns: number[]; total: number }

export function runMoodRun(style: OutingStyle, idx: number, start: Record<AcademyStatKey, number>): MoodRunResult {
    const mixN = (idx * 2654435761) >>> 0;
    let s: AcademyStateSnapshot = enroll(`simmood-${idx}`, BOND_OF(idx), start, 1 + (mixN % 5), (mixN >> 3) % 2 === 0);
    const stageTurns = [0, 0, 0, 0, 0];
    let counted = 0;
    const outedSeason = new Set<number>();
    for (let steps = 0; steps < MAX_STEPS && !s.graduated; steps++) {
        if (s.pendingInterrupt) {
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined ? { actionType: 'RESOLVE_INTERRUPT' } : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }
        const turn = s.currentTurn;
        const season = Math.floor((turn - 1) / SEASON);
        const wantOut = style === 'often' ? turn % 2 === 0 : (turn - 1) % SEASON === 0 && !outedSeason.has(season);
        let next: AcademyStateSnapshot | null = null;
        if (wantOut) {
            try { next = resolveAcademyAction(s, { actionType: 'OUTING' }, YINGCHUAN_GIMMICK); outedSeason.add(season); }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; }
        }
        if (!next && s.energy < 40) {
            try { next = resolveAcademyAction(s, { actionType: 'RECUPERATE' }, YINGCHUAN_GIMMICK); }
            catch (e) { if (!(e instanceof AcademyActionError)) throw e; }
        }
        if (!next) {
            const need = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;
            let action: AcademyActionPayload = { actionType: 'REST' };
            if (s.energy >= need) {
                let low: AcademyStatKey = ACADEMY_STAT_KEYS[0];
                for (const k of ACADEMY_STAT_KEYS) if (s.stats[k] < s.stats[low]) low = k;
                action = { actionType: 'TRAIN', targetStat: low };
            }
            next = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
        }
        s = next;
        if (s.currentTurn !== turn && counted < 36) { stageTurns[moodStageOf(s.mood)]++; counted++; }
    }
    return { stageTurns, total: ACADEMY_STAT_KEYS.reduce((a, k) => a + s.stats[k], 0) };
}

export interface StyleSummary { style: OutingStyle; pct: number[]; goodPct: number; normalPct: number; badPct: number; avgTotal: number; sets: { goodPct: number; normalPct: number; badPct: number }[] }

export function measureStyle(style: OutingStyle, seeds: number, sets: number): StyleSummary {
    const starts = simStarts(seeds * sets);
    const sum = [0, 0, 0, 0, 0];
    let total = 0; let n = 0;
    const perSet: { goodPct: number; normalPct: number; badPct: number }[] = [];
    for (let g = 0; g < sets; g++) {
        const sub = [0, 0, 0, 0, 0];
        for (let i = 0; i < seeds; i++) {
            const idx = g * seeds + i;
            const r = runMoodRun(style, idx, starts[idx]);
            r.stageTurns.forEach((v, k) => { sum[k] += v; sub[k] += v; });
            total += r.total; n++;
        }
        const t = sub.reduce((a, b) => a + b, 0) || 1;
        perSet.push({ goodPct: (sub[3] + sub[4]) * 100 / t, normalPct: sub[2] * 100 / t, badPct: (sub[0] + sub[1]) * 100 / t });
    }
    const t = sum.reduce((a, b) => a + b, 0) || 1;
    return { style, pct: sum.map((v) => v * 100 / t), goodPct: (sum[3] + sum[4]) * 100 / t, normalPct: sum[2] * 100 / t, badPct: (sum[0] + sum[1]) * 100 / t, avgTotal: total / n, sets: perSet };
}

const f1 = (v: number): string => v.toFixed(1);

if (require.main === module) {
    const seeds = Number(process.env.SEEDS || 200);
    const sets = Number(process.env.SETS || 3);
    const coefOn = ACADEMY_MOOD_STAGES.enabled;
    let allIn = true; let maxDiff = 0;
    for (const style of ['often', 'seldom'] as OutingStyle[]) {
        ACADEMY_MOOD_STAGES.enabled = true;
        const five = measureStyle(style, seeds, sets);
        ACADEMY_MOOD_STAGES.enabled = false;
        const old = measureStyle(style, seeds, sets);
        const diff = (five.avgTotal - old.avgTotal) * 100 / old.avgTotal;
        maxDiff = Math.max(maxDiff, Math.abs(diff));
        const ok = Math.abs(five.goodPct - 35) <= 10 && Math.abs(five.normalPct - 35) <= 10 && Math.abs(five.badPct - 30) <= 10;
        if (!ok) allIn = false;
        console.log(`[${style === 'often' ? '常外出' : '少外出'}] 極差/差/普通/好/極好 = ${five.pct.map(f1).join(' / ')}  ｜ 好+極好 ${f1(five.goodPct)}  普通 ${f1(five.normalPct)}  差+極差 ${f1(five.badPct)}  ${ok ? '在範圍內' : '超出範圍'}`);
        console.log(`    各組 好+極好/普通/差+極差：${five.sets.map((x) => `${f1(x.goodPct)}/${f1(x.normalPct)}/${f1(x.badPct)}`).join('  ')}`);
        console.log(`    結業五維總和平均：五段 ${f1(five.avgTotal)}、舊三段 ${f1(old.avgTotal)}、差 ${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`);
    }
    ACADEMY_MOOD_STAGES.enabled = coefOn;
    console.log(`seeds=${seeds}×${sets}組  占比全在範圍內：${allIn ? '是' : '否'}  平均屬性差最大 ${maxDiff.toFixed(2)}%（門檻 1.5%）`);
}
