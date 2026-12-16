// @spec-source → 生活技能專屬玩法企劃表 archery（射箭）；PROG-2-12013
/**
 * ArcheryPlay — 射箭「看風放箭」
 * 準心在靶前晃動，旗子顯示這一箭的風向與風力；風會把箭吹偏，玩家要抓準心加上風偏後落在紅心的時機放箭。
 * 專屬變化：每箭隨機風；「屏息」按住可讓準心變穩，但整局只有 3 秒氣。共 5 箭，總分過門檻。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const ARCHERY_ARROWS = 5;
export const ARCHERY_SUCCESS_SCORE = 36;
export const ARCHERY_DRAW_SCORE = 24;
export const ARCHERY_BREATH_SEC = 3;
/** 風與晃動都以「靶半徑」為單位 */
const WIND_PUSH = 0.3;
const SWAY_X = 0.8;
const SWAY_Y = 0.3;

/** 落點離靶心距離（靶半徑比例）→ 環數分 */
export function archeryRingScore(dist: number): number {
    if (dist < 0.08) return 10;
    if (dist < 0.2) return 8;
    if (dist < 0.4) return 5;
    if (dist < 0.7) return 3;
    return 0;
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/archery', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'target', slot: 'target', shape: 'archery_target', source: 'vector', partSprite: 'life/skill-art/parts/part_archery_target', fx: 0.28, fy: 0.2, fw: 0.44, fh: 0.7, missingArt: '箭靶（五環紅心，木架立在草地）' },
    { id: 'sight', slot: 'tool', shape: 'crosshair', source: 'vector', fx: 0.46, fy: 0.5, fw: 0.08, fh: 0.12, missingArt: '弓與準心（Q 版弓，拉滿狀態）' },
    { id: 'flag', slot: 'target', shape: 'wind_flag', source: 'vector', fx: 0.8, fy: 0.5, fw: 0.14, fh: 0.4, missingArt: '風向旗（三種風力：微風、強風、逆風）' },
    { id: 'hit', slot: 'feedback', shape: 'arrow_mark', source: 'vector', fx: 0.48, fy: 0.55, fw: 0.05, fh: 0.08, missingArt: '命中箭矢（插在靶上，附抖動兩幀）' },
    { id: 'breath', slot: 'target', shape: 'breath_gauge', source: 'vector', fx: 0.05, fy: 0.3, fw: 0.08, fh: 0.4 },
];
const controls: PlayControl[] = [
    { id: 'hold_breath', labelKey: 'life.play.archery.breath', kind: 'hold', shape: 'button', fx: 0.04, fy: 0.02, fw: 0.28, fh: 0.18, tint: 'ok' },
    { id: 'shoot', labelKey: 'life.play.archery.shoot', kind: 'tap', shape: 'button', fx: 0.4, fy: 0.02, fw: 0.34, fh: 0.18, tint: 'gold' },
];

export const ARCHERY_DEF: SkillPlayDef = {
    skillId: 'archery', nameKey: 'life.play.archery.name', hintKey: 'life.play.archery.hint',
    coreOp: '準心晃動時抓時機按放箭，記得算上風偏',
    twist: '每箭隨機風向風力；屏息整局只有 3 秒；5 箭總分過門檻',
    expGame: 'timing', durationSec: 30, art, controls,
};

class ArcheryInstance implements SkillPlayInstance {
    private t = 0;
    private phase = 0;
    private readonly ph: number;
    private wind: number;
    private arrow = 0;
    private total = 0;
    private breath = ARCHERY_BREATH_SEC;
    private holding = false;
    private lastHit: { x: number; y: number; score: number } | null = null;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.ph = rng() * 6.28;
        this.wind = this.newWind();
    }

    private newWind(): number { return this.rng() * 2 - 1; }

    /** 準心目前相對靶心的位置（靶半徑比例，-1～1） */
    sight(): { x: number; y: number } {
        return { x: Math.sin(this.phase * 1.3 + this.ph) * SWAY_X, y: Math.sin(this.phase * 0.8) * SWAY_Y };
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        const steady = this.holding && this.breath > 0;
        if (steady) this.breath = Math.max(0, this.breath - dt);
        this.phase += dt * (steady ? 0.35 : 1);
        if (this.t >= ARCHERY_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'hold_breath') { this.holding = down; return; }
        if (id !== 'shoot' || !down) return;
        const s = this.sight();
        const x = s.x + this.wind * WIND_PUSH;
        const y = s.y;
        const score = archeryRingScore(Math.hypot(x, y));
        this.total += score;
        this.lastHit = { x, y, score };
        this.arrow += 1;
        this.wind = this.newWind();
        if (this.arrow >= ARCHERY_ARROWS) this.finish('clear');
    }

    private finish(why: string): void {
        const outcome = this.total >= ARCHERY_SUCCESS_SCORE ? 'success' : this.total >= ARCHERY_DRAW_SCORE ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.total / (ARCHERY_ARROWS * 10), 0, 1), endedBy: why };
    }

    view(): PlayView {
        const s = this.sight();
        const parts: PartState[] = [
            { id: 'sight', dx: s.x * 0.22, dy: s.y * 0.35 },
            { id: 'flag', value: (this.wind + 1) / 2, tint: Math.abs(this.wind) > 0.6 ? 'bad' : 'good' },
            { id: 'breath', value: this.breath / ARCHERY_BREATH_SEC },
            this.lastHit
                ? { id: 'hit', dx: this.lastHit.x * 0.22, dy: this.lastHit.y * 0.35, visible: true, tint: this.lastHit.score >= 8 ? 'good' : 'ok' }
                : { id: 'hit', visible: false },
        ];
        return {
            parts,
            statusKey: 'life.play.archery.status', statusArgs: [String(Math.min(this.arrow + 1, ARCHERY_ARROWS)), String(ARCHERY_ARROWS), String(this.total)],
            twistKey: Math.abs(this.wind) > 0.6 ? 'life.play.archery.twist.strong' : 'life.play.archery.twist.light', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const ARCHERY_ENTRY: SkillPlayEntry = { def: ARCHERY_DEF, create: (rng) => new ArcheryInstance(rng) };
