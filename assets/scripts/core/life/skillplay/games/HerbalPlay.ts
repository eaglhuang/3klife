// @spec-source → 生活技能專屬玩法企劃表 herbal（採藥的／辨藥配方）；PROG-2-12013
/**
 * HerbalPlay — 採藥的「辨藥配方」
 * 藥櫃六格抽屜，每局依症狀（風寒／發熱／腹痛）有兩味對症藥、一味有害藥。
 * 點對的抽屜累積；點到有害藥當場失敗；點錯三次失敗。
 * 專屬變化：每局隨機症狀與藥櫃排列，對症藥組合每局不同。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const HERB_SYMPTOMS = ['cold', 'fever', 'belly'] as const;
export const HERB_NEED = 2;
export const HERB_MISTAKES = 3;
const POWDER_SEC = 0.6;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'herb_wall', sprite: 'life/skill-art/popups/herbal', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'cabinet', slot: 'tool', shape: 'herb_wall', source: 'vector', fx: 0.02, fy: 0, fw: 0.96, fh: 0.44, missingArt: '藥櫃抽屜' },
    { id: 'tag', slot: 'target', shape: 'sick_tag', source: 'vector', fx: 0.36, fy: 0.6, fw: 0.28, fh: 0.2, missingArt: '病症牌' },
    { id: 'powder', slot: 'feedback', shape: 'powder', source: 'vector', fx: 0.3, fy: 0.42, fw: 0.4, fh: 0.16, missingArt: '藥粉' },
];
const controls: PlayControl[] = [0, 1, 2, 3, 4, 5].map((i) => ({
    id: `d${i}`, labelKey: `life.play.herbal.h${i}`, kind: 'tap' as const, shape: 'drawer' as const,
    fx: 0.03 + (i % 3) * 0.33, fy: i < 3 ? 0.2 : 0.02, fw: 0.28, fh: 0.16,
}));

export const HERBAL_DEF: SkillPlayDef = {
    skillId: 'herbal', nameKey: 'life.play.herbal.name', hintKey: 'life.play.herbal.hint',
    coreOp: '從藥櫃挑出對症的兩味藥，避開有害藥',
    twist: '每局隨機症狀與藥櫃排列；對症藥組合每局不同，點到有害藥當場失敗',
    expGame: 'medicine', durationSec: 30, art, controls,
};

function pickIdx(rng: () => number, n: number): number { return Math.floor(rng() * n) % n; }

class HerbalInstance implements SkillPlayInstance {
    private t = 0;
    private powder = 0;
    private correct = 0;
    private mistakes = 0;
    private readonly sym: number;
    private readonly good = new Set<number>();
    private readonly harm: number;
    private readonly picked = new Set<number>();
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.sym = pickIdx(rng, HERB_SYMPTOMS.length);
        const order = [0, 1, 2, 3, 4, 5];
        for (let i = order.length - 1; i > 0; i--) { const j = pickIdx(rng, i + 1); [order[i], order[j]] = [order[j], order[i]]; }
        this.good.add(order[0]); this.good.add(order[1]);
        this.harm = order[2];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.powder = Math.max(0, this.powder - dt);
        if (this.t >= HERBAL_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || !/^d[0-5]$/.test(id)) return;
        const idx = Number(id.slice(1));
        if (this.picked.has(idx)) return;
        this.picked.add(idx);
        this.powder = POWDER_SEC;
        if (idx === this.harm) { this.finish('poison'); return; }
        if (this.good.has(idx)) {
            this.correct += 1;
            if (this.correct >= HERB_NEED) this.finish('clear');
            return;
        }
        this.mistakes += 1;
        if (this.mistakes >= HERB_MISTAKES) this.finish('wrong');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.mistakes === 0 ? 'success' : 'draw';
        this.done = { outcome, bonusRatio: Math.max(0, Math.min(1, this.correct / HERB_NEED - this.mistakes * 0.2)), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'tag', tint: (['cold', 'hot', 'ok'] as const)[this.sym] },
            { id: 'powder', visible: this.powder > 0, value: this.powder / POWDER_SEC },
        ];
        return {
            parts,
            statusKey: 'life.play.herbal.status', statusArgs: [String(this.correct), String(HERB_NEED), String(this.mistakes), String(HERB_MISTAKES)],
            twistKey: `life.play.herbal.sym.${HERB_SYMPTOMS[this.sym]}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const HERBAL_ENTRY: SkillPlayEntry = { def: HERBAL_DEF, create: (rng) => new HerbalInstance(rng) };
