// @spec-source → 生活技能專屬玩法企劃表 acupuncture（針灸推拿／找穴下針）；PROG-2-12013
/**
 * AcupuncturePlay — 針灸的「找穴下針」
 * 人體圖上六個穴位，先點選穴位，再按住「下針」推針，放開即入針。
 * 針入深度 0.4～0.7 且在目標穴上才算中；太深（>0.85）或下錯穴都會喊痛。中三穴成功，喊痛三次失敗。
 * 專屬變化：每局隨機病症，目標穴位組合不同。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const ACU_NEED = 3;
export const ACU_PAIN_MAX = 3;
const DEPTH_RATE = 0.8;
const GOOD_LO = 0.4;
const GOOD_HI = 0.7;
const TOO_DEEP = 0.85;
const GLOW_SEC = 0.3;
const PTS: readonly { fx: number; fy: number }[] = [
    { fx: 0.33, fy: 0.64 }, { fx: 0.51, fy: 0.64 }, { fx: 0.33, fy: 0.44 },
    { fx: 0.51, fy: 0.44 }, { fx: 0.33, fy: 0.24 }, { fx: 0.51, fy: 0.24 },
];
const TWISTS = ['head', 'shoulder', 'waist'] as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'clinic_wall', sprite: 'life/skill-art/popups/acupuncture', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'body', slot: 'target', shape: 'body_map', source: 'vector', partSprite: 'life/skill-art/play/body_map', fx: 0.25, fy: 0.06, fw: 0.5, fh: 0.84 },
    ...PTS.map((p, i): ArtPart => ({ id: `pt${i}`, slot: 'target', shape: 'acu_point', source: 'vector', fx: p.fx, fy: p.fy, fw: 0.1, fh: 0.12 })),
    { id: 'needle', slot: 'tool', shape: 'needle', source: 'vector', partSprite: 'life/skill-art/play/needle', fx: 0.4, fy: 0.02, fw: 0.2, fh: 0.2 },
    { id: 'depth', slot: 'target', shape: 'breath_gauge', source: 'vector', fx: 0.82, fy: 0.22, fw: 0.07, fh: 0.6, missingArt: '深度條' },
    { id: 'glow', slot: 'feedback', shape: 'spark', source: 'vector', fx: 0.3, fy: 0.3, fw: 0.4, fh: 0.4, missingArt: '針光' },
];
const controls: PlayControl[] = [
    ...PTS.map((p, i): PlayControl => ({ id: `p${i}`, labelKey: '', kind: 'tap', shape: 'acu_point', fx: p.fx, fy: p.fy, fw: 0.1, fh: 0.12 })),
    { id: 'needle', labelKey: 'life.play.acupuncture.needle', kind: 'hold', shape: 'needle', fx: 0.03, fy: 0.02, fw: 0.3, fh: 0.18 },
];

export const ACU_DEF: SkillPlayDef = {
    skillId: 'acupuncture', nameKey: 'life.play.acupuncture.name', hintKey: 'life.play.acupuncture.hint',
    coreOp: '點選亮起的穴位，按住下針控制深度，放開入針',
    twist: '每局隨機病症，目標穴位組合不同；太深或下錯穴都會喊痛',
    expGame: 'medicine', durationSec: 30, art, controls,
};

function pickIdx(rng: () => number, n: number): number { return Math.floor(rng() * n) % n; }

class AcupunctureInstance implements SkillPlayInstance {
    private t = 0;
    private aim = -1;
    private depth = 0;
    private holding = false;
    private glow = 0;
    private hits = 0;
    private pain = 0;
    private readonly kind: number;
    private readonly targets: Set<number>;
    private readonly hit = new Set<number>();
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.kind = pickIdx(rng, TWISTS.length);
        const order = [0, 1, 2, 3, 4, 5];
        for (let i = order.length - 1; i > 0; i--) { const j = pickIdx(rng, i + 1); [order[i], order[j]] = [order[j], order[i]]; }
        this.targets = new Set(order.slice(0, ACU_NEED));
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.glow = Math.max(0, this.glow - dt);
        if (this.holding) this.depth = Math.min(1, this.depth + DEPTH_RATE * dt);
        if (this.t >= ACU_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'needle') {
            if (down) { this.holding = true; return; }
            if (!this.holding) return;
            this.holding = false;
            this.insert();
            return;
        }
        const m = /^p([0-5])$/.exec(id);
        if (m && down) this.aim = Number(m[1]);
    }

    private insert(): void {
        const d = this.depth;
        this.depth = 0;
        if (this.aim < 0) return;
        if (!this.targets.has(this.aim)) { this.pain += 1; }
        else if (d >= GOOD_LO && d <= GOOD_HI) {
            if (!this.hit.has(this.aim)) { this.hit.add(this.aim); this.hits += 1; this.glow = GLOW_SEC; }
        } else if (d > TOO_DEEP) { this.pain += 1; }
        if (this.pain >= ACU_PAIN_MAX) { this.finish('pain'); return; }
        if (this.hits >= ACU_NEED) this.finish('clear');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.pain === 0 ? 'success' : 'draw';
        else if (why === 'timeout' && this.hits >= ACU_NEED - 1) outcome = 'draw';
        this.done = { outcome, bonusRatio: Math.min(1, this.hits / ACU_NEED), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'depth', value: this.depth },
            { id: 'glow', visible: this.glow > 0, value: this.glow / GLOW_SEC },
        ];
        PTS.forEach((_, i) => {
            parts.push({ id: `pt${i}`, value: this.targets.has(i) && !this.hit.has(i) ? 1 : 0, tint: this.aim === i ? 'hot' : 'none' });
        });
        return {
            parts,
            statusKey: 'life.play.acupuncture.status', statusArgs: [String(this.hits), String(ACU_NEED), String(this.pain), String(ACU_PAIN_MAX)],
            progress: clamp(this.hits / ACU_NEED, 0, 1),
            twistKey: `life.play.acupuncture.twist.${TWISTS[this.kind]}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const ACU_ENTRY: SkillPlayEntry = { def: ACU_DEF, create: (rng) => new AcupunctureInstance(rng) };
