// @spec-source → 軍師智力軍事動向偵知分段與情報頻寬演算法規格書.md（doc_spec_0589）§5 戰中敵方下一手預告；PROG-2-11205
/**
 * EnemyIntentForecast — 敵方下一手預告（純邏輯，不依賴 cc）
 *
 * 輸入是依當下局面推估的敵軍出兵路線（敵軍可臨時改手），依軍師智力分段決定「看得多準」：每一路各擲一次，沒看準就換成另一路。
 * 擲骰只由「場次鹽值、回合、推估路線」推出，不吃存檔亂數源（不影響戰鬥結果），同一回合重畫結果不變；
 * 同一組輸入下智力越高，看準的路只會多不會少。
 *
 * Unity 對照：像把 AI 的 Intent 資料經過一層 Perception Filter 再給 HUD。
 */
import { readableFontSize } from '../../shared/ReadableFontSize';
import type { BattleLabelTranslate } from './BattleDamageSourceLabel';
import { identityTranslate } from './BattleDamageSourceLabel';

export type EnemyIntentBand = 'blind' | 'basic' | 'advanced' | 'master';

export interface EnemyIntentTier {
    minInt: number;
    /** 每一路看準的機率 0～1 */
    accuracy: number;
}

export interface EnemyIntentChipStyle {
    /** 版面比例（0～1，相對設計畫布寬高）：左緣、上緣、寬、高；不寫死像素，避免壓到 HUD（PROG-2-11205 修正） */
    leftRatio: number;
    topRatio: number;
    widthRatio: number;
    heightRatio: number;
    fontSize: number;
    /** 小螢幕字級下限（螢幕 CSS px） */
    minCssPx: number;
    /** 底板預留行數（實際高度不超過 heightRatio） */
    maxLines: number;
    fill: string;
    fillAlpha: number;
    ring: string;
    tint: string;
}

export interface EnemyIntentConfig {
    basic: EnemyIntentTier;
    advanced: EnemyIntentTier;
    master: EnemyIntentTier;
    chip: EnemyIntentChipStyle;
}

export const DEFAULT_ENEMY_INTENT_CONFIG: EnemyIntentConfig = {
    basic: { minInt: 50, accuracy: 0.55 },
    advanced: { minInt: 70, accuracy: 0.8 },
    master: { minInt: 90, accuracy: 1 },
    chip: { leftRatio: 0.15, topRatio: 0.0815, widthRatio: 0.169, heightRatio: 0.096, fontSize: 18, minCssPx: 11, maxLines: 3, fill: '#160F09', fillAlpha: 215, ring: '#8A6A2F', tint: '#F2E6C8' },
};

/** 預告條在設計畫布上的矩形（左上原點，設計 px）；比例換算集中在這裡 */
export function enemyIntentChipRect(style: EnemyIntentChipStyle, canvasWidth: number, canvasHeight: number): { x: number; y: number; width: number; height: number } {
    return {
        x: style.leftRatio * canvasWidth,
        y: style.topRatio * canvasHeight,
        width: style.widthRatio * canvasWidth,
        height: style.heightRatio * canvasHeight,
    };
}

/** 字級與底板高：小螢幕放大到 minCssPx；底板貼合 maxLines 行、不超過版面矩形高度（再長由文字自動縮小） */
export function enemyIntentChipText(style: EnemyIntentChipStyle, rectHeight: number, cssScale: number): { fontSize: number; lineHeight: number; height: number } {
    const fontSize = readableFontSize(style.fontSize, cssScale, style.minCssPx);
    const lineHeight = fontSize + 2;
    return { fontSize, lineHeight, height: Math.min(rectHeight, lineHeight * style.maxLines + 4) };
}

/** 讀 data/enemy-intent.json；欄位缺漏或型別不符就逐欄退回預設 */
export function parseEnemyIntentConfig(raw: unknown): EnemyIntentConfig {
    const source = (raw ?? {}) as Record<string, unknown>;
    const merge = <T extends object>(fallback: T, value: unknown): T => {
        const out = { ...fallback } as Record<string, unknown>;
        const input = (value ?? {}) as Record<string, unknown>;
        for (const key of Object.keys(out)) {
            if (typeof input[key] === typeof out[key]) out[key] = input[key];
        }
        return out as T;
    };
    const d = DEFAULT_ENEMY_INTENT_CONFIG;
    return {
        basic: merge(d.basic, source.basic),
        advanced: merge(d.advanced, source.advanced),
        master: merge(d.master, source.master),
        chip: merge(d.chip, source.chip),
    };
}

export function resolveEnemyIntentBand(int: number, config: EnemyIntentConfig = DEFAULT_ENEMY_INTENT_CONFIG): EnemyIntentBand {
    if (int >= config.master.minInt) return 'master';
    if (int >= config.advanced.minInt) return 'advanced';
    if (int >= config.basic.minInt) return 'basic';
    return 'blind';
}

export interface EnemyIntentAdvisor {
    name: string;
    int: number;
}

/** 主將與參謀官取智力高者研判；同分用排前面的（主將） */
export function pickEnemyIntentAdvisor(candidates: ReadonlyArray<EnemyIntentAdvisor | null | undefined>): EnemyIntentAdvisor | null {
    let best: EnemyIntentAdvisor | null = null;
    for (const candidate of candidates) {
        if (candidate && Number.isFinite(candidate.int) && (!best || candidate.int > best.int)) best = candidate;
    }
    return best;
}

export interface EnemyIntentInput {
    /** 依當下局面推估的敵軍出兵路線（0 起算） */
    plannedLanes: readonly number[];
    /** 看走眼時可能誤報的路線（0 起算），通常是敵方後排還空著的路 */
    candidateLanes: readonly number[];
    advisorInt: number;
    turn: number;
    /** 場次鹽值（如敵將 id），讓不同戰場的誤判不同 */
    salt: string;
}

export interface EnemyIntentForecast {
    band: EnemyIntentBand;
    /** 研判的路線（0 起算，由小到大）；blind 恆為空 */
    lanes: number[];
}

/** 字串雜湊成 [0,1) */
function roll(seed: string): number {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ (hash >>> 15), 2246822519);
    return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

export function forecastEnemyLanes(input: EnemyIntentInput, config: EnemyIntentConfig = DEFAULT_ENEMY_INTENT_CONFIG): EnemyIntentForecast {
    const band = resolveEnemyIntentBand(input.advisorInt, config);
    if (band === 'blind') return { band, lanes: [] };
    const accuracy = config[band].accuracy;
    const planned = [...input.plannedLanes].sort((a, b) => a - b);
    const base = `${input.salt}|${input.turn}|${planned.join(',')}`;
    const wrong = input.candidateLanes.filter((lane) => !planned.includes(lane));
    const takeWrong = (seed: string): number | null =>
        wrong.length > 0 ? wrong.splice(Math.floor(roll(seed) * wrong.length), 1)[0] : null;
    const lanes: number[] = [];
    if (planned.length === 0) {
        // 敵軍按兵不動：沒看準時會虛報一路
        if (roll(`${base}|idle`) >= accuracy) {
            const lane = takeWrong(`${base}|idle-lane`);
            if (lane !== null) lanes.push(lane);
        }
    }
    for (const lane of planned) {
        if (roll(`${base}|${lane}`) < accuracy) lanes.push(lane);
        else lanes.push(takeWrong(`${base}|${lane}|alt`) ?? lane);
    }
    return { band, lanes: lanes.sort((a, b) => a - b) };
}

/** 手機版短句：不帶軍師名；完整句放在「戰況」裡 */
export function enemyIntentShortText(forecast: EnemyIntentForecast, tr: BattleLabelTranslate = identityTranslate): string {
    if (forecast.band === 'blind') return tr('battle.intent.short.blind', '敵情：看不透');
    if (forecast.lanes.length === 0) return tr('battle.intent.short.none', '敵情：可能不增兵');
    const names = forecast.lanes.map((lane) => tr('battle.lane.label', '第 {0} 路', lane + 1)).join(tr('battle.lane.join', '、'));
    if (forecast.band === 'master') return tr('battle.intent.short.master', '敵情：可能走{0}（把握很高）', names);
    if (forecast.band === 'advanced') return tr('battle.intent.short.advanced', '敵情：可能走{0}（把握不低）', names);
    return tr('battle.intent.short.basic', '敵情：可能走{0}（只是猜測）', names);
}

/** 橫拿敵方塊的一小格：只講猜哪一路，把握多高看「戰況」 */
export function enemyIntentCompactText(forecast: EnemyIntentForecast, tr: BattleLabelTranslate = identityTranslate): string {
    if (forecast.band === 'blind') return tr('battle.intent.compact.blind', '猜不出來');
    if (forecast.lanes.length === 0) return tr('battle.intent.compact.none', '猜：不增兵');
    return tr('battle.intent.compact.lanes', '猜：第{0}路', forecast.lanes.map((lane) => lane + 1).join(tr('battle.lane.join', '、')));
}

/** 預告文字（路線以 1 起算） */
export function enemyIntentText(forecast: EnemyIntentForecast, advisorName: string, tr: BattleLabelTranslate = identityTranslate): string {
    if (forecast.band === 'blind') return tr('battle.intent.blind', '{0}：看不透敵軍的下一步', advisorName);
    if (forecast.lanes.length === 0) return tr('battle.intent.none', '{0}：敵軍下回合可能不增兵', advisorName);
    const names = forecast.lanes.map((lane) => tr('battle.lane.label', '第 {0} 路', lane + 1)).join(tr('battle.lane.join', '、'));
    if (forecast.band === 'master') return tr('battle.intent.master', '{0}：敵軍下回合可能走{1}（把握很高，仍可能改手）', advisorName, names);
    if (forecast.band === 'advanced') return tr('battle.intent.advanced', '{0}：敵軍下回合可能走{1}（把握不低）', advisorName, names);
    return tr('battle.intent.basic', '{0}：敵軍下回合可能走{1}（只是猜測）', advisorName, names);
}
