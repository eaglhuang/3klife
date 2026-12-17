// @spec-source → 生活技能專屬玩法企劃表 tea_roast（炒茶）；PROG-2-12013
/**
 * TeaRoastPlay — 炒茶「翻鍋不停，溫度壓在綠區」
 * 按住「翻炒」讓茶葉不停翻動（放手就停），鍋溫會自己往上爬；溫度過高時點「撤火」把火壓下來。
 * 全程溫度落在綠區的時間占比夠高就成功；鍋燒太熱或久不翻炒就焦了。
 * 專屬變化：每局茶種隨機，茶種不同升溫快慢也不同。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const ROAST_GREEN: readonly [number, number] = [0.4, 0.7];
export const ROAST_SCORCH = 0.85;
export const ROAST_SCORCH_SEC = 2.5; // 閒置最快的茶種也要 5 秒以上才焦（舊 1.5 約 4.4 秒）
export const ROAST_UNSTIRRED_SEC = 6; // 開場至少 5 秒不因沒翻炒而失敗
export const ROAST_COOL = 0.15;
/** 茶種：嫩芽、青茶、老葉的鍋溫上升速度（每秒） */
export const ROAST_KINDS: readonly number[] = [0.14, 0.18, 0.22];
const DURATION = 30;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/tea_roast', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '炒茶的彈出插圖' },
    { id: 'wok', slot: 'tool', shape: 'wok', source: 'vector', fx: 0.36, fy: 0.3, fw: 0.36, fh: 0.36 },
    { id: 'leaf', slot: 'target', shape: 'tea_leaf', source: 'vector', fx: 0.44, fy: 0.42, fw: 0.2, fh: 0.16 },
    { id: 'heat', slot: 'target', shape: 'heat_gauge', source: 'vector', fx: 0.84, fy: 0.3, fw: 0.08, fh: 0.5, missingArt: '溫度條' },
    { id: 'smoke', slot: 'feedback', shape: 'steam', source: 'vector', fx: 0.2, fy: 0.62, fw: 0.3, fh: 0.3, missingArt: '茶香煙' },
];
const controls: PlayControl[] = [
    { id: 'stir', labelKey: 'life.play.roast.stir', kind: 'hold', shape: 'spatula', fx: 0.04, fy: 0.04, fw: 0.42, fh: 0.2 },
    { id: 'cool', labelKey: 'life.play.roast.cool', kind: 'tap', shape: 'flame', fx: 0.54, fy: 0.04, fw: 0.42, fh: 0.2 },
];

export const TEA_ROAST_DEF: SkillPlayDef = {
    skillId: 'tea_roast', nameKey: 'life.play.roast.name', hintKey: 'life.play.roast.hint',
    coreOp: '按住翻炒讓茶葉不停動，鍋溫過高時點撤火，讓溫度留在綠區',
    twist: '每局茶種隨機，升溫快慢不同；鍋燒到 0.85 以上太久、或放手不翻就焦了',
    expGame: 'tea', durationSec: DURATION, art, controls,
};

class TeaRoastInstance implements SkillPlayInstance {
    private t = 0;
    private heat = 0.2;
    private stirDown = false;
    private unstirredSec = 0;
    private hotSec = 0;
    private greenSec = 0;
    private done: PlayResult | null = null;
    private readonly kind: number;

    constructor(rng: () => number) {
        this.kind = Math.floor(rng() * ROAST_KINDS.length) % ROAST_KINDS.length;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.heat = clamp(this.heat + ROAST_KINDS[this.kind] * dt, 0, 1);
        this.unstirredSec = this.stirDown ? 0 : this.unstirredSec + dt;
        this.hotSec = this.heat > ROAST_SCORCH ? this.hotSec + dt : 0;
        if (this.heat >= ROAST_GREEN[0] && this.heat <= ROAST_GREEN[1]) this.greenSec += dt;
        if (this.hotSec > ROAST_SCORCH_SEC || this.unstirredSec > ROAST_UNSTIRRED_SEC) { this.finish('scorch', 'fail'); return; }
        if (this.t >= DURATION) {
            const ratio = this.greenSec / DURATION;
            this.finish('timeout', ratio >= 0.8 ? 'success' : ratio >= 0.6 ? 'draw' : 'fail');
        }
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'stir') { this.stirDown = down; return; }
        if (id === 'cool' && down) this.heat = clamp(this.heat - ROAST_COOL, 0, 1);
    }

    private finish(endedBy: string, outcome: PlayResult['outcome']): void {
        const ratio = clamp(this.greenSec / DURATION, 0, 1);
        this.done = { outcome, bonusRatio: endedBy === 'timeout' ? ratio : 0, endedBy };
    }

    view(): PlayView {
        const inGreen = this.heat >= ROAST_GREEN[0] && this.heat <= ROAST_GREEN[1];
        const parts: PartState[] = [
            { id: 'heat', value: this.heat, value2: ROAST_GREEN[1], tint: inGreen ? 'good' : this.heat > ROAST_GREEN[1] ? 'hot' : 'cold' },
            { id: 'wok', value: this.stirDown ? 1 : 0 },
            { id: 'leaf', value: this.stirDown ? 1 : 0.5, tint: 'green' },
            { id: 'smoke', visible: this.heat > ROAST_GREEN[1], value: this.heat },
        ];
        return {
            parts,
            statusKey: 'life.play.roast.status', statusArgs: [String(Math.round(this.heat * 100)), String(Math.round(this.greenSec / Math.max(1, this.t) * 100))],
            twistKey: `life.play.roast.kind.${this.kind}`, twistArgs: [],
            progress: clamp(this.greenSec / DURATION, 0, 1),
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const TEA_ROAST_ENTRY: SkillPlayEntry = { def: TEA_ROAST_DEF, create: (rng) => new TeaRoastInstance(rng) };
