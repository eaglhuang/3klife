// @spec-source → 生活技能專屬玩法企劃表 hunting（打獵的）；PROG-2-12013
/**
 * HuntingPlay — 打獵「潛行射獵」
 * 按住潛行就往獵物靠近（距離條縮短）；獵物回頭看你的時候要放開不動，否則警戒條會升高，滿了獵物就跑。
 * 距離進入射程就按「射箭」，警戒未滿即命中。太早射會射偏（失敗）。
 * 專屬變化：每局隨機獵物（兔子回頭快、鹿慢、雉雞忽然轉頭）；風向影響被發現的速度。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const HUNT_RANGE = 0.2;
const PREY = {
    rabbit: { watch: [0.8, 1.2], away: [1.2, 2.4], gain: 1.0 },
    deer: { watch: [1.2, 1.8], away: [2.2, 3.4], gain: 0.7 },
    pheasant: { watch: [0.6, 1.6], away: [1.0, 3.0], gain: 1.3 },
} as const;
type PreyKind = keyof typeof PREY;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/hunting', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'cover', slot: 'target', shape: 'grass_tuft', source: 'vector', fx: 0.02, fy: 0.12, fw: 0.3, fh: 0.4, missingArt: '草叢遮蔽（前景，可晃動）' },
    { id: 'prey', slot: 'target', shape: 'prey', source: 'vector', fx: 0.58, fy: 0.3, fw: 0.3, fh: 0.32, missingArt: '獵物（兔、鹿、雉三種，側身；回頭一幀）' },
    { id: 'alert', slot: 'target', shape: 'catch_gauge', source: 'vector', fx: 0.9, fy: 0.12, fw: 0.07, fh: 0.8, missingArt: '警戒條' },
    { id: 'wind', slot: 'tool', shape: 'wind_flag', source: 'vector', fx: 0.46, fy: 0.72, fw: 0.1, fh: 0.2 },
    { id: 'leaf', slot: 'feedback', shape: 'leaf', source: 'vector', fx: 0.2, fy: 0.5, fw: 0.12, fh: 0.12, missingArt: '草葉（晃動三幀）' },
];
const controls: PlayControl[] = [
    { id: 'sneak', labelKey: 'life.play.hunting.sneak', kind: 'hold', shape: 'footprint', fx: 0.05, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'green' },
    { id: 'shoot', labelKey: 'life.play.hunting.shoot', kind: 'tap', shape: 'bow', fx: 0.55, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'gold' },
];

export const HUNT_DEF: SkillPlayDef = {
    skillId: 'hunting', nameKey: 'life.play.hunting.name', hintKey: 'life.play.hunting.hint',
    coreOp: '按住潛行靠近，獵物回頭就放開，進入射程時射箭',
    twist: '隨機獵物（兔回頭快、鹿慢、雉忽轉）；風向影響被發現的速度',
    expGame: 'timing', durationSec: 30, art, controls,
};

class HuntingInstance implements SkillPlayInstance {
    private t = 0;
    private dist = 1;
    private alert = 0;
    private facing = false;
    private phaseLeft: number;
    private sneaking = false;
    private done: PlayResult | null = null;
    private readonly kind: PreyKind;
    private readonly windMul: number;
    private readonly rng: () => number;

    constructor(rng: () => number) {
        this.rng = rng;
        const kinds: PreyKind[] = ['rabbit', 'deer', 'pheasant'];
        this.kind = kinds[Math.floor(rng() * kinds.length) % kinds.length];
        this.windMul = rng() < 0.5 ? 0.8 : 1.25;
        this.phaseLeft = this.span(PREY[this.kind].away);
    }

    private span(r: readonly number[]): number { return r[0] + this.rng() * (r[1] - r[0]); }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.phaseLeft -= dt;
        if (this.phaseLeft <= 0) {
            this.facing = !this.facing;
            this.phaseLeft = this.span(this.facing ? PREY[this.kind].watch : PREY[this.kind].away);
        }
        if (this.sneaking) {
            if (!this.facing) this.dist = Math.max(0, this.dist - 0.12 * dt);
            else this.alert = clamp(this.alert + 0.8 * PREY[this.kind].gain * this.windMul * dt, 0, 1);
        } else {
            this.alert = clamp(this.alert - 0.2 * dt, 0, 1);
        }
        if (this.alert >= 1) this.finish('flee');
        else if (this.t >= HUNT_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'sneak') this.sneaking = down;
        else if (id === 'shoot' && down) {
            if (this.dist > HUNT_RANGE) this.finish('early');
            else this.finish('hit');
        }
    }

    private finish(why: string): void {
        const outcome: PlayResult['outcome'] = why === 'hit' ? 'success' : 'fail';
        this.done = { outcome, bonusRatio: why === 'hit' ? clamp(1 - this.alert, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'prey', dx: this.facing ? -0.02 : 0, tint: this.facing ? 'bad' : 'good' },
            { id: 'alert', value: this.alert, tint: this.alert > 0.6 ? 'bad' : 'ok' },
            { id: 'wind', value: this.windMul > 1 ? 0.8 : 0.2 },
            { id: 'leaf', visible: this.sneaking, value: (this.t * 3) % 1, dx: this.sneaking ? 0.04 * Math.sin(this.t * 12) : 0 },
            { id: 'cover', dx: this.sneaking ? 0.01 * Math.sin(this.t * 10) : 0 },
        ];
        return {
            parts,
            statusKey: 'life.play.hunting.status', statusArgs: [String(Math.round(this.dist * 100)), String(Math.round(this.alert * 100))],
            twistKey: `life.play.hunting.twist.${this.kind}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const HUNT_ENTRY: SkillPlayEntry = { def: HUNT_DEF, create: (rng) => new HuntingInstance(rng) };
