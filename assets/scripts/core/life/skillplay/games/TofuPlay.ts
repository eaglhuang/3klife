// @spec-source → 生活技能專屬玩法企劃表 tofu（做豆腐）；PROG-2-12013
/**
 * TofuPlay — 做豆腐「壓出剛好的水」
 * 按住「壓」讓壓板慢慢下壓，出水量條往上走；水量落在綠區時點「成型」就是好豆腐。
 * 壓過頭（超過 0.9）豆腐就碎了。
 * 專屬變化：每局豆漿濃度隨機；濃的豆漿出水慢，要壓得久一點。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const TOFU_GREEN: readonly [number, number] = [0.55, 0.72];
export const TOFU_EDGE: readonly [number, number] = [0.45, 0.8];
export const TOFU_OVER = 0.9;
const BASE_RATE = 0.3;
const DURATION = 30;
/** 開場版（openingVersion）：壓過頭時顯示的台詞鍵（需在 i18n 補上） */
export const TOFU_OPENING_LINE_KEY = 'life.play.tofu.opening.overflow';
/** 開場版：台詞顯示秒數，以及壓過頭後水量回填的位置 */
const OPENING_LINE_SEC = 1.5;
const OPENING_REFILL = TOFU_GREEN[0];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/tofu', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'plate', slot: 'tool', shape: 'press_plate', source: 'vector', fx: 0.36, fy: 0.36, fw: 0.36, fh: 0.3, missingArt: '壓板' },
    { id: 'mold', slot: 'target', shape: 'mold', source: 'vector', fx: 0.06, fy: 0.3, fw: 0.3, fh: 0.3, missingArt: '豆腐模' },
    { id: 'water', slot: 'target', shape: 'heat_gauge', source: 'vector', fx: 0.82, fy: 0.3, fw: 0.08, fh: 0.5, missingArt: '出水量條' },
    { id: 'drop', slot: 'feedback', shape: 'drop', source: 'vector', fx: 0.46, fy: 0.66, fw: 0.14, fh: 0.2, missingArt: '水滴' },
];
const controls: PlayControl[] = [
    { id: 'press', labelKey: 'life.play.tofu.press', kind: 'hold', shape: 'press_plate', fx: 0.04, fy: 0.04, fw: 0.42, fh: 0.2 },
    { id: 'set', labelKey: 'life.play.tofu.set', kind: 'tap', shape: 'mold', fx: 0.54, fy: 0.04, fw: 0.42, fh: 0.2 },
];

export const TOFU_DEF: SkillPlayDef = {
    skillId: 'tofu', nameKey: 'life.play.tofu.name', hintKey: 'life.play.tofu.hint2',
    coreOp: '按住壓板慢慢下壓，出水量落在綠區時點成型',
    twist: '每局豆漿濃度隨機；濃的出水慢，壓過 0.9 豆腐碎掉',
    expGame: 'cooking', durationSec: DURATION, art, controls,
};

export class TofuInstance implements SkillPlayInstance {
    private t = 0;
    private water = 0;
    private pressDown = false;
    private done: PlayResult | null = null;
    private readonly density: number;
    /** 開場版旗標：預設 false，走原本規則 */
    private readonly openingVersion: boolean;
    /** 開場版台詞剩餘秒數 */
    private lineLeft = 0;

    constructor(rng: () => number, openingVersion = false) {
        this.density = 0.6 + rng() * 0.4;
        this.openingVersion = openingVersion;
    }

    /** 濃度越高出水越慢 */
    private get rate(): number { return BASE_RATE * (1.3 - this.density); }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.lineLeft > 0) this.lineLeft = Math.max(0, this.lineLeft - dt);
        if (this.pressDown) {
            this.water = clamp(this.water + this.rate * dt, 0, 1);
            if (this.water >= TOFU_OVER) {
                if (!this.openingVersion) { this.finish('crushed', 'fail'); return; }
                // 開場版：不失敗，台詞一行後水量回填，繼續玩
                this.water = OPENING_REFILL;
                this.lineLeft = OPENING_LINE_SEC;
            }
        }
        // 開場版：時間到一律成功（仍走同一個 finish 結果路徑，獎勵不變）
        if (this.t >= DURATION) this.finish('timeout', this.openingVersion ? 'success' : 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'press') { this.pressDown = down; return; }
        if (id === 'set' && down) {
            const inGreen = this.water >= TOFU_GREEN[0] && this.water <= TOFU_GREEN[1];
            const inEdge = this.water >= TOFU_EDGE[0] && this.water <= TOFU_EDGE[1];
            this.finish('set', inGreen ? 'success' : inEdge ? 'draw' : 'fail');
        }
    }

    private finish(endedBy: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? 1 - Math.abs(this.water - (TOFU_GREEN[0] + TOFU_GREEN[1]) / 2) * 4 : 0;
        this.done = { outcome, bonusRatio: clamp(bonus, 0, 1), endedBy };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'plate', value: this.water, tint: this.pressDown ? 'hot' : 'none' },
            { id: 'water', value: this.water, value2: TOFU_GREEN[1], tint: this.water >= TOFU_GREEN[0] && this.water <= TOFU_GREEN[1] ? 'good' : 'ok' },
            { id: 'drop', visible: this.pressDown, value: this.water },
        ];
        const showLine = this.lineLeft > 0;
        return {
            parts,
            statusKey: showLine ? TOFU_OPENING_LINE_KEY : 'life.play.tofu.status',
            statusArgs: showLine ? [] : [String(Math.round(this.water * 100))],
            progress: this.water,
            twistKey: this.density > 0.8 ? 'life.play.tofu.twist.thick' : 'life.play.tofu.twist.thin', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const TOFU_ENTRY: SkillPlayEntry = { def: TOFU_DEF, create: (rng) => new TofuInstance(rng) };
