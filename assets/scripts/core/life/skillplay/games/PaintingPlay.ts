// @spec-source → 生活技能專屬玩法企劃表 painting（畫畫）；PROG-2-12013
/**
 * PaintingPlay — 畫畫「調色疊色」
 * 依序畫山、水、樹三個題材，每個題材要用指定的顏料配方（畫面上用符號顯示，例如 ●●▲）。
 * 點顏料鈕把顏色一層層疊上去（最多 4 層），疊好按「落筆」；配方對才算畫好，錯了這一筆報廢。
 * 疊錯可以按「洗筆」清掉重疊（洗筆不扣分，但花時間）。三筆全對成功；兩筆平手；其餘失敗。
 * 專屬變化：每局三個題材的配方隨機。與書法的「按住長短」不同，這裡比的是配方，不是時間。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const MOTIFS = ['mountain', 'water', 'tree'] as const;
export const PIGMENTS = 3;
export const MIX_MAX = 4;
export const GLYPHS = ['●', '◆', '▲'] as const;
const DUR = 40;

/** 三個題材的配方（每個 2～3 層顏料編號，已排序）；rng 呼叫順序固定，測試可重建 */
export function paintingRecipes(rng: () => number): number[][] {
    return MOTIFS.map(() => {
        const n = 2 + Math.floor(rng() * 2);
        return Array.from({ length: n }, () => Math.min(PIGMENTS - 1, Math.floor(rng() * PIGMENTS))).sort((a, b) => a - b);
    });
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'paper_sheet', sprite: 'life/skill-art/popups/painting', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '潑墨彈出插圖（畫紙與硯台）' },
    { id: 'mountain', slot: 'target', shape: 'mountain', source: 'vector', fx: 0.08, fy: 0.5, fw: 0.36, fh: 0.36, missingArt: '山（墨染山形，三段濃淡）' },
    { id: 'water', slot: 'target', shape: 'water_wave', source: 'vector', fx: 0.5, fy: 0.5, fw: 0.42, fh: 0.2, missingArt: '水波（淡墨橫紋）' },
    { id: 'tree', slot: 'target', shape: 'tree_mark', source: 'vector', fx: 0.56, fy: 0.12, fw: 0.3, fh: 0.36, missingArt: '樹（墨點枝幹）' },
    { id: 'band', slot: 'target', shape: 'thermo_band', source: 'vector', fx: 0.9, fy: 0.1, fw: 0.05, fh: 0.8 },
    { id: 'ink', slot: 'target', shape: 'ink_gauge', source: 'vector', fx: 0.04, fy: 0.1, fw: 0.06, fh: 0.8, missingArt: '墨量條' },
    { id: 'brush', slot: 'tool', shape: 'brush', source: 'vector', fx: 0.2, fy: 0.06, fw: 0.1, fh: 0.2, missingArt: '畫筆（筆鋒飽蘸墨色）' },
    { id: 'bloom', slot: 'feedback', shape: 'ink_bloom', source: 'vector', fx: 0.04, fy: 0.04, fw: 0.92, fh: 0.92, missingArt: '墨暈（落墨時擴散）' },
];
const controls: PlayControl[] = [
    ...[0, 1, 2].map((i): PlayControl => ({ id: `pig${i}`, labelKey: `life.play.painting.pig${i}`, kind: 'tap', shape: 'brush', fx: 0.04 + i * 0.2, fy: 0.04, fw: 0.18, fh: 0.2, tint: (['black', 'green', 'oolong'] as const)[i] })),
    { id: 'apply', labelKey: 'life.play.painting.apply', kind: 'tap', shape: 'brush', fx: 0.66, fy: 0.04, fw: 0.14, fh: 0.2, tint: 'good' },
    { id: 'wash', labelKey: 'life.play.painting.wash', kind: 'tap', shape: 'button', fx: 0.82, fy: 0.04, fw: 0.14, fh: 0.2, tint: 'cold' },
];

export const PAINTING_DEF: SkillPlayDef = {
    skillId: 'painting', nameKey: 'life.play.painting.name', hintKey: 'life.play.painting.hint',
    coreOp: '照配方符號疊顏料（最多四層），疊對按落筆；疊錯可洗筆重來',
    twist: '每局三個題材的顏料配方隨機',
    expGame: 'tea', durationSec: DUR, art, controls,
};

const glyphs = (list: readonly number[]): string => list.map((i) => GLYPHS[i]).join('') || '—';

class PaintingInstance implements SkillPlayInstance {
    private t = 0;
    private readonly recipes: number[][];
    private round = 0;
    private mix: number[] = [];
    private good = 0;
    private fails = 0;
    private flash = 0;
    private flashOk = false;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.recipes = paintingRecipes(rng);
    }

    /** 測試用：目前題材的配方 */
    peekRecipe(): number[] { return this.recipes[Math.min(this.round, MOTIFS.length - 1)]; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.t >= DUR) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const pm = /^pig(\d)$/.exec(id);
        if (pm) { if (this.mix.length < MIX_MAX) this.mix.push(Number(pm[1])); return; }
        if (id === 'wash') { this.mix = []; return; }
        if (id !== 'apply' || this.mix.length === 0) return;
        const want = this.recipes[this.round];
        const have = [...this.mix].sort((a, b) => a - b);
        const ok = want.length === have.length && want.every((v, i) => v === have[i]);
        if (ok) this.good += 1; else this.fails += 1;
        this.flash = 0.4;
        this.flashOk = ok;
        this.mix = [];
        this.round += 1;
        if (this.round >= MOTIFS.length) this.finish('done');
    }

    private finish(why: string): void {
        const outcome = why !== 'done' ? 'fail' : this.good === MOTIFS.length ? 'success' : this.good === MOTIFS.length - 1 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.good / MOTIFS.length, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const cur = Math.min(this.round, MOTIFS.length - 1);
        const parts: PartState[] = MOTIFS.map((m, i) => ({ id: m, tint: i < this.round ? 'good' : i === this.round ? 'gold' : 'cold' }));
        parts.push({ id: 'ink', value: this.mix.length / MIX_MAX });
        parts.push({ id: 'bloom', visible: this.flash > 0, tint: this.flashOk ? 'good' : 'bad' });
        return {
            parts,
            statusKey: 'life.play.painting.status',
            statusArgs: [String(cur + 1), String(MOTIFS.length), glyphs(this.recipes[cur]), glyphs(this.mix), String(this.fails)],
            twistKey: 'life.play.painting.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const PAINTING_ENTRY: SkillPlayEntry = { def: PAINTING_DEF, create: (rng) => new PaintingInstance(rng) };
