// @spec-source → 生活技能專屬玩法企劃表 foraging（採野菜的）；PROG-2-12013
/**
 * ForagingPlay — 採野菜「辨草採摘」
 * 六叢草會陸續冒出來，每叢草的葉色可能是可食的（能採），也可能是毒草（碰了就算失誤）。
 * 點可食的採進籃子；過一陣子沒採就枯掉，不算錯。採滿 9 株且失誤不超過一次即完成，誤採兩次就失敗；草叢枯得快、毒草比較多。
 * 專屬變化：隨機今日可食植物；毒草有時長得跟可食的很像（葉色只差一點點）。
 */
import tuning from '../../../../../resources/data/skill-play-foraging.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const FORAGE_GOAL: number = tuning.goal;
export const FORAGE_MISS_OK: number = tuning.missOk;
const FAIL_MISTAKES: number = tuning.failMistakes;
const PATCH_LIFE: number = tuning.life;
const SPAWN_GAP: number = tuning.spawnGap;
const POISON_RATIO: number = tuning.poisonRatio;
const SLOTS = 6;

const PATCH_X = [0.06, 0.36, 0.66, 0.06, 0.36, 0.66];
const PATCH_Y = [0.55, 0.55, 0.55, 0.22, 0.22, 0.22];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    ...Array.from({ length: SLOTS }, (_, i) => ({
        id: `patch${i}`, slot: 'target' as const, shape: 'grass_tuft' as const, source: 'vector' as const,
        fx: PATCH_X[i], fy: PATCH_Y[i], fw: 0.28, fh: 0.28, missingArt: i === 0 ? '草叢（可食與毒草兩種葉色）' : undefined,
    })),
    { id: 'basket', slot: 'tool', shape: 'basket', source: 'vector', fx: 0.38, fy: 0.88, fw: 0.2, fh: 0.1, missingArt: '籃子（竹編）' },
    { id: 'leaf', slot: 'feedback', shape: 'leaf', source: 'vector', fx: 0.4, fy: 0.72, fw: 0.14, fh: 0.12 },
];
const controls: PlayControl[] = Array.from({ length: SLOTS }, (_, i) => ({
    id: `patch${i}`, labelKey: 'life.play.foraging.patch', kind: 'tap' as const, shape: 'grass_tuft' as const,
    fx: PATCH_X[i], fy: PATCH_Y[i], fw: 0.28, fh: 0.28, tint: 'green' as const,
}));

export const FORAGE_DEF: SkillPlayDef = {
    skillId: 'foraging', nameKey: 'life.play.foraging.name', hintKey: 'life.play.foraging.hint2',
    coreOp: '從冒出的草叢中，點可食的採進籃子，避開毒草',
    twist: '隨機今日可食植物；毒草有時長得很像，葉色只差一點',
    expGame: 'medicine', durationSec: 35, art, controls,
};

interface Patch { kind: 'edible' | 'poison' | null; life: number }

class ForagingInstance implements SkillPlayInstance {
    private t = 0;
    private spawnTimer = 0.6;
    private picked = 0;
    private mistakes = 0;
    private flash = 0;
    private readonly patches: Patch[] = Array.from({ length: SLOTS }, () => ({ kind: null, life: 0 }));
    private readonly lookalike: boolean;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.lookalike = rng() < 0.5;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        for (const p of this.patches) {
            if (p.kind === null) continue;
            p.life -= dt;
            if (p.life <= 0) p.kind = null;
        }
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
            this.spawnTimer = SPAWN_GAP;
            const empty = this.patches.map((p, i) => (p.kind === null ? i : -1)).filter((i) => i >= 0);
            if (empty.length > 0) {
                const i = empty[Math.floor(this.rng() * empty.length) % empty.length];
                this.patches[i] = { kind: this.rng() < POISON_RATIO ? 'poison' : 'edible', life: PATCH_LIFE };
            }
        }
        if (this.picked >= FORAGE_GOAL) this.finish(this.mistakes <= FORAGE_MISS_OK ? 'clear' : 'rough');
        else if (this.mistakes >= FAIL_MISTAKES) this.finish('poisoned');
        else if (this.t >= FORAGE_DEF.durationSec) this.finish(this.picked >= tuning.drawPicked ? 'short' : 'timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        const m = /^patch(\d)$/.exec(id);
        if (!m) return;
        const p = this.patches[Number(m[1])];
        if (!p || p.kind === null) return;
        if (p.kind === 'edible') { this.picked += 1; this.flash = 0.4; }
        else { this.mistakes += 1; }
        p.kind = null;
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'rough' || why === 'short') outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.mistakes / 3, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = this.patches.map((p, i) => {
            if (p.kind === null) return { id: `patch${i}`, visible: false };
            const poisonTint = this.lookalike ? 'item1' : 'black';
            return { id: `patch${i}`, visible: true, value: clamp(p.life / PATCH_LIFE, 0, 1), tint: p.kind === 'edible' ? 'green' : poisonTint } as PartState;
        });
        parts.push({ id: 'basket', value: this.picked / FORAGE_GOAL });
        parts.push({ id: 'leaf', visible: this.flash > 0 });
        return {
            parts,
            statusKey: 'life.play.foraging.status', statusArgs: [String(this.picked), String(FORAGE_GOAL), String(this.mistakes)],
            twistKey: `life.play.foraging.twist.${this.lookalike ? 'lookalike' : 'clear'}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FORAGE_ENTRY: SkillPlayEntry = { def: FORAGE_DEF, create: (rng) => new ForagingInstance(rng) };
