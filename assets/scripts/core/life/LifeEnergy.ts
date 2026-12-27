// @spec-source → Q版生活系統規格書 QLIFE-01 第 6.10 節（精力與作息時段）；PROG-2-10301
/**
 * LifeEnergy.ts — 武將精力：每時段消耗／恢復、疲勞等級、疲勞對挑場景的權重（純邏輯，不依賴 cc）
 *
 * 職責：精力值（0～max）的帳本、時段結算、事件加減、等級分級、換算成場景分數乘數。
 * 不負責：存檔落地（呼叫端存 snapshot()）、精力條繪製（StreetQHeadProto 讀 ratio）。
 * Unity 對照：一個帶 ScriptableObject 設定的 Stamina 元件。
 */
import energyData from '../../../resources/data/life-energy.json';
import type { LifeChronotype, LifeSceneDef, LifeSceneTag } from './types';

export interface LifeEnergyConfig {
    schema: string;
    max: number;
    startDefault: number;
    tagDelta: Partial<Record<LifeSceneTag, number>>;
    sceneDelta: Record<string, number>;
    sleepScenes: string[];
    restScenes: string[];
    sleepGain: { deepNight: number; otherSlot: number };
    deepNightSlot: number;
    noSleepPenalty: number;
    drainMulBySlot: Record<LifeChronotype, Record<string, number>>;
    levels: { exhausted: number; tired: number; fresh: number };
    sceneWeight: Record<'tired' | 'exhausted', { rest: number; hardTag: number; other: number }>;
    hardTags: LifeSceneTag[];
    restTags: LifeSceneTag[];
    events: Record<string, number>;
}

export const DEFAULT_LIFE_ENERGY: LifeEnergyConfig = energyData as unknown as LifeEnergyConfig;

export type EnergyLevel = 'exhausted' | 'tired' | 'ok' | 'fresh';
type SceneLike = Pick<LifeSceneDef, 'id' | 'tag'>;

export function energyLevel(cfg: LifeEnergyConfig, value: number): EnergyLevel {
    if (value <= cfg.levels.exhausted) return 'exhausted';
    if (value <= cfg.levels.tired) return 'tired';
    return value >= cfg.levels.fresh ? 'fresh' : 'ok';
}

/** 場景是否算「休息場景」（睡覺處、茶館、澡堂、醫館，或帶休息標籤） */
export function isRestScene(cfg: LifeEnergyConfig, scene: SceneLike): boolean {
    return cfg.sleepScenes.indexOf(scene.id) >= 0 || cfg.restScenes.indexOf(scene.id) >= 0
        || scene.tag.some(t => cfg.restTags.indexOf(t) >= 0);
}

/**
 * 待在某場景一個時段後的精力增減。
 * 睡覺處：深夜 +sleepGain.deepNight、其他時段 +otherSlot；深夜沒睡覺扣 noSleepPenalty。
 * 其他場景：標籤增減取各標籤加總＋場景覆寫；消耗（負值）再乘夜貓／日行的時段倍率，恢復不乘。
 */
export function slotDelta(cfg: LifeEnergyConfig, scene: SceneLike, slot: number, chrono: LifeChronotype): number {
    if (cfg.sleepScenes.indexOf(scene.id) >= 0) {
        return slot === cfg.deepNightSlot ? cfg.sleepGain.deepNight : cfg.sleepGain.otherSlot;
    }
    let d = cfg.sceneDelta[scene.id] ?? 0;
    for (const t of scene.tag) d += cfg.tagDelta[t] ?? 0;
    if (slot === cfg.deepNightSlot) d += cfg.noSleepPenalty;
    if (d < 0) d *= cfg.drainMulBySlot[chrono]?.[String(slot)] ?? 1;
    return d;
}

/** 疲勞對場景分數的乘數（精力夠＝1）。喜好分數照舊，只是累了更想休息、不想操練。 */
export function energySceneMul(cfg: LifeEnergyConfig, energy: number | undefined, scene: SceneLike): number {
    if (energy === undefined) return 1;
    const lv = energyLevel(cfg, energy);
    if (lv !== 'tired' && lv !== 'exhausted') return 1;
    const w = cfg.sceneWeight[lv];
    if (isRestScene(cfg, scene)) return w.rest;
    if (scene.tag.some(t => cfg.hardTags.indexOf(t) >= 0)) return w.hardTag;
    return w.other;
}

export class LifeEnergyBook {
    private readonly _v = new Map<string, number>();

    public constructor(private readonly _cfg: LifeEnergyConfig = DEFAULT_LIFE_ENERGY, initial?: Record<string, number>) {
        if (initial) for (const k of Object.keys(initial)) this._v.set(k, this.clamp(initial[k]));
    }

    private clamp(v: number): number { return Math.max(0, Math.min(this._cfg.max, v)); }

    /** 目前精力（沒紀錄的武將用 startDefault） */
    public raw(id: string): number { return this._v.get(id) ?? this._cfg.startDefault; }
    /** 0～1，精力條直接用 */
    public ratio(id: string): number { return this.raw(id) / this._cfg.max; }
    public level(id: string): EnergyLevel { return energyLevel(this._cfg, this.raw(id)); }

    /** 一個時段結算（呼叫端每個時段、對每位武將呼叫一次）；回新精力值 */
    public applySlot(id: string, scene: SceneLike, slot: number, chrono: LifeChronotype): number {
        const next = this.clamp(this.raw(id) + slotDelta(this._cfg, scene, slot, chrono));
        this._v.set(id, next);
        return next;
    }

    /** 互動事件（見 life-energy.json events）；未知事件不動、回現值 */
    public applyEvent(id: string, event: string): number {
        const d = this._cfg.events[event];
        if (d === undefined) return this.raw(id);
        const next = this.clamp(this.raw(id) + d);
        this._v.set(id, next);
        return next;
    }

    /** 任意增減（夾在 0～max，不超過上限）；回實際變化量（撞上限或下限時小於 d） */
    public addDelta(id: string, d: number): number {
        if (!Number.isFinite(d)) return 0;
        const before = this.raw(id);
        this._v.set(id, this.clamp(before + d));
        return this.raw(id) - before;
    }

    public sceneMul(id: string, scene: SceneLike): number {
        return energySceneMul(this._cfg, this.raw(id), scene);
    }

    /** 存檔用快照（走本機 adapter／伺服器 API） */
    public snapshot(): Record<string, number> {
        const o: Record<string, number> = {};
        this._v.forEach((v, k) => { o[k] = v; });
        return o;
    }
}
