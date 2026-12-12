// @spec-source → 生活技能專屬玩法企劃表 music_tea（泡茶）；PROG-2-12013
/**
 * TeaBrewPlay — 泡茶「三杯茶，各有各的水溫」
 * 水壺的水溫來回升降，每杯隨機抽一種茶葉，每種茶葉有自己的好水溫帶；水溫指針落在帶內按「沖水」才是好茶。
 * 專屬變化：每局隨機一種「爐火」（旺火升降快／文火升降慢）；燙壞兩杯立刻失敗。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PartTint, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';

export const TEA_CUPS = 3;
/** 茶葉：好水溫帶（0～1，1＝滾水） */
export const TEA_LEAVES: readonly { id: PartTint; lo: number; hi: number }[] = [
    { id: 'green', lo: 0.62, hi: 0.76 },
    { id: 'oolong', lo: 0.76, hi: 0.88 },
    { id: 'black_tea', lo: 0.88, hi: 0.99 },
];
const OK_MARGIN = 0.06;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', sprite: 'life/skill-art/popups/music_tea', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'teapot', slot: 'tool', shape: 'teapot', source: 'vector', fx: 0.05, fy: 0.38, fw: 0.26, fh: 0.4, missingArt: '茶壺（側面，壺嘴朝右，Q 版木桌上）' },
    { id: 'steam', slot: 'feedback', shape: 'steam', source: 'vector', fx: 0.1, fy: 0.74, fw: 0.16, fh: 0.22 },
    { id: 'thermo', slot: 'target', shape: 'thermo', source: 'vector', fx: 0.4, fy: 0.12, fw: 0.1, fh: 0.8, missingArt: '水溫刻度尺（直式，下冷上熱，附指針）' },
    { id: 'band', slot: 'target', shape: 'thermo_band', source: 'vector', fx: 0.4, fy: 0.12, fw: 0.1, fh: 0.8 },
    { id: 'leaf', slot: 'target', shape: 'tea_leaf', source: 'vector', fx: 0.56, fy: 0.5, fw: 0.14, fh: 0.28, missingArt: '三種茶葉（綠茶嫩芽、烏龍捲球、紅茶黑葉）各一張小圖' },
    { id: 'cup0', slot: 'target', shape: 'tea_cup', source: 'vector', fx: 0.56, fy: 0.12, fw: 0.1, fh: 0.2, missingArt: '茶杯（空、好茶、燙壞三態）' },
    { id: 'cup1', slot: 'target', shape: 'tea_cup', source: 'vector', fx: 0.68, fy: 0.12, fw: 0.1, fh: 0.2 },
    { id: 'cup2', slot: 'target', shape: 'tea_cup', source: 'vector', fx: 0.8, fy: 0.12, fw: 0.1, fh: 0.2 },
];
const controls: PlayControl[] = [
    { id: 'pour', labelKey: 'life.play.tea.pour', kind: 'tap', shape: 'button', fx: 0.76, fy: 0.5, fw: 0.2, fh: 0.28, tint: 'gold' },
];

export const TEA_DEF: SkillPlayDef = {
    skillId: 'music_tea', nameKey: 'life.play.tea.name', hintKey: 'life.play.tea.hint',
    coreOp: '看水溫指針，落在這杯茶葉的好水溫帶時按沖水',
    twist: '每杯隨機茶葉（帶位置不同）；每局隨機爐火快慢；燙壞兩杯失敗',
    expGame: 'tea', durationSec: 30, art, controls,
};

class TeaBrewInstance implements SkillPlayInstance {
    private t = 0;
    private cup = 0;
    private score = 0;
    private bad = 0;
    private temp = 0;
    private dir = 1;
    private readonly speed: number;
    private readonly twistId: string;
    private leaf: (typeof TEA_LEAVES)[number];
    private readonly cups: PartTint[] = ['none', 'none', 'none'];
    private done: PlayResult | null = null;
    private flash = 0;

    constructor(private readonly rng: () => number) {
        const strong = rng() < 0.5;
        this.speed = strong ? 0.42 : 0.28;
        this.twistId = strong ? 'strong' : 'mild';
        this.leaf = this.nextLeaf();
    }

    private nextLeaf(): (typeof TEA_LEAVES)[number] {
        return TEA_LEAVES[Math.floor(this.rng() * TEA_LEAVES.length) % TEA_LEAVES.length];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        this.temp += this.dir * this.speed * dt;
        if (this.temp >= 1) { this.temp = 1; this.dir = -1; }
        if (this.temp <= 0) { this.temp = 0; this.dir = 1; }
        if (this.t >= TEA_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || id !== 'pour' || !down) return;
        const { lo, hi } = this.leaf;
        let tint: PartTint;
        if (this.temp >= lo && this.temp <= hi) { tint = 'good'; this.score += 2; }
        else if (this.temp >= lo - OK_MARGIN && this.temp <= hi + OK_MARGIN) { tint = 'ok'; this.score += 1; }
        else { tint = 'bad'; this.bad += 1; }
        this.cups[this.cup] = tint;
        this.flash = 0.5;
        this.cup += 1;
        if (this.bad >= 2) { this.finish('burn'); return; }
        if (this.cup >= TEA_CUPS) { this.finish('clear'); return; }
        this.leaf = this.nextLeaf();
    }

    private finish(why: string): void {
        const outcome = why === 'burn' || why === 'timeout' ? 'fail' : this.score >= 5 ? 'success' : this.score >= 3 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: this.score / (TEA_CUPS * 2), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'thermo', value: this.temp },
            { id: 'band', value: this.leaf.lo, value2: this.leaf.hi },
            { id: 'leaf', tint: this.leaf.id },
            { id: 'teapot', dx: this.dir > 0 ? 0 : 0.005, tint: this.temp > 0.9 ? 'hot' : 'none' },
            { id: 'steam', value: this.temp, visible: this.temp > 0.6 },
            ...this.cups.map((c, i) => ({ id: `cup${i}`, tint: c })),
        ];
        return {
            parts,
            statusKey: 'life.play.tea.status', statusArgs: [String(Math.min(this.cup + 1, TEA_CUPS)), String(TEA_CUPS)],
            twistKey: `life.play.tea.twist.${this.twistId}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const TEA_ENTRY: SkillPlayEntry = { def: TEA_DEF, create: (rng) => new TeaBrewInstance(rng) };
