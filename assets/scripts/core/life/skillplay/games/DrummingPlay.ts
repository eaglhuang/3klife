// @spec-source → 生活技能專屬玩法企劃表 drumming（擊鼓的）；PROG-2-12013
/**
 * DrummingPlay — 擊鼓「跟拍」
 * 左右兩面鼓，節奏譜上的拍點依序經過判定線，該敲哪面就點哪面；拍點準時判定寬度見設定檔。
 * 專屬變化：節奏型隨機（左右順序每場不同）；後半段加速。敲錯面算沒中；沒有拍點時亂敲算多敲，多敲太多直接失敗。
 */
import tuning from '../../../../../resources/data/skill-play-drumming.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const DRUM_BEATS = 12;
export const DRUM_SUCCESS_HITS: number = tuning.successHits;
export const DRUM_DRAW_HITS: number = tuning.drawHits;
export const DRUM_STRAY_LIMIT: number = tuning.strayLimit;
const SLOW_GAP: number = tuning.slowGap;
const FAST_GAP: number = tuning.fastGap;
const FAST_FROM = 6;
const WINDOW: number = tuning.window;
const FIRST_AT = 1.0;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/drumming', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'drum_l', slot: 'target', shape: 'drum', source: 'vector', fx: 0.04, fy: 0.22, fw: 0.36, fh: 0.5, missingArt: '鼓面（左，漆紅鼓身、獸皮面）' },
    { id: 'drum_r', slot: 'target', shape: 'drum', source: 'vector', fx: 0.6, fy: 0.22, fw: 0.36, fh: 0.5, missingArt: '鼓面（右，同上）' },
    { id: 'beat', slot: 'target', shape: 'beat_track', source: 'vector', fx: 0.04, fy: 0.76, fw: 0.92, fh: 0.1, missingArt: '節奏譜（拍點由右往左移向判定線）' },
    { id: 'stick', slot: 'tool', shape: 'drumstick', source: 'vector', fx: 0.36, fy: 0.5, fw: 0.28, fh: 0.2, missingArt: '鼓槌（一對，木柄）' },
    { id: 'wave', slot: 'feedback', shape: 'shockwave', source: 'vector', fx: 0.3, fy: 0.3, fw: 0.4, fh: 0.4, missingArt: '震波（鼓面外擴的圓環，三幀）' },
];
const controls: PlayControl[] = [
    { id: 'drum_l', labelKey: 'life.play.drumming.left', kind: 'tap', shape: 'drum', fx: 0.04, fy: 0.02, fw: 0.44, fh: 0.16, tint: 'item4' },
    { id: 'drum_r', labelKey: 'life.play.drumming.right', kind: 'tap', shape: 'drum', fx: 0.52, fy: 0.02, fw: 0.44, fh: 0.16, tint: 'item2' },
];

export const DRUM_DEF: SkillPlayDef = {
    skillId: 'drumming', nameKey: 'life.play.drumming.name', hintKey: 'life.play.drumming.hint2',
    coreOp: '拍點經過判定線時，敲對應的那面鼓',
    twist: '左右節奏型每場隨機；後半段加速；沒拍點時亂敲算多敲，多敲超過三次就失敗',
    expGame: 'timing', durationSec: 30, art, controls,
};

interface Beat { at: number; side: number; judged: boolean; }

class DrummingInstance implements SkillPlayInstance {
    private t = 0;
    private readonly beats: Beat[] = [];
    private hits = 0;
    private strays = 0;
    private lastFlash = 0;
    private lastSide = 0;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        let at = FIRST_AT;
        for (let i = 0; i < DRUM_BEATS; i++) {
            this.beats.push({ at, side: this.rng() < 0.5 ? 0 : 1, judged: false });
            at += i + 1 >= FAST_FROM ? FAST_GAP : SLOW_GAP;
        }
    }

    /** 下一個未判定的拍（沒有回 null） */
    private next(): Beat | null { return this.beats.find((b) => !b.judged) ?? null; }

    /** 下一拍的進度 0～1（1＝正在判定線上） */
    private progress(): number {
        const b = this.next();
        if (!b) return 0;
        const span = b.at - (this.beats.indexOf(b) > 0 ? this.beats[this.beats.indexOf(b) - 1].at : 0);
        return clamp(1 - (b.at - this.t) / Math.max(0.01, span), 0, 1);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.lastFlash = Math.max(0, this.lastFlash - dt);
        for (const b of this.beats) if (!b.judged && this.t > b.at + WINDOW) b.judged = true;
        if (!this.next()) this.finish('clear');
        else if (this.t > 30) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const side = id === 'drum_l' ? 0 : id === 'drum_r' ? 1 : -1;
        if (side < 0) return;
        let best: Beat | null = null;
        for (const b of this.beats) {
            if (b.judged || Math.abs(this.t - b.at) > WINDOW) continue;
            if (!best || Math.abs(this.t - b.at) < Math.abs(this.t - best.at)) best = b;
        }
        if (!best) {
            this.strays += 1;
            if (this.strays > DRUM_STRAY_LIMIT) this.finish('flail');
            return;
        }
        best.judged = true;
        this.lastSide = side;
        this.lastFlash = 0.3;
        if (best.side === side) this.hits += 1;
        if (!this.next()) this.finish('clear');
    }

    private finish(why: string): void {
        const outcome = why === 'flail' ? 'fail' : this.hits >= DRUM_SUCCESS_HITS ? 'success' : this.hits >= DRUM_DRAW_HITS ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.hits / DRUM_BEATS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const b = this.next();
        const parts: PartState[] = [
            { id: 'drum_l', value: this.lastFlash > 0 && this.lastSide === 0 ? 1 : 0 },
            { id: 'drum_r', value: this.lastFlash > 0 && this.lastSide === 1 ? 1 : 0 },
            { id: 'beat', value: this.progress(), tint: !b ? 'none' : b.side === 0 ? 'item4' : 'item2' },
            { id: 'stick', dx: (this.lastSide === 0 ? -0.2 : 0.2) * (this.lastFlash > 0 ? 1 : 0.5) },
            { id: 'wave', visible: this.lastFlash > 0, dx: this.lastSide === 0 ? -0.2 : 0.2 },
        ];
        return {
            parts,
            statusKey: 'life.play.drumming.status', statusArgs: [String(this.hits), String(DRUM_BEATS)],
            progress: this.beats.filter((b) => b.judged).length / DRUM_BEATS,
            twistKey: this.t >= this.beats[FAST_FROM - 1].at ? 'life.play.drumming.twist.fast' : 'life.play.drumming.twist.slow', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const DRUM_ENTRY: SkillPlayEntry = { def: DRUM_DEF, create: (rng) => new DrummingInstance(rng) };
