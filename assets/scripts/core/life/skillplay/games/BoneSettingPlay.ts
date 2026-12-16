// @spec-source → 生活技能專屬玩法企劃表 bonesetting（接骨的／對骨復位）；PROG-2-12013
/**
 * BoneSettingPlay — 接骨的「對骨復位」
 * 骨塊沿橫軸移動：按住左右「拉」鈕牽引，鬆手時判定；骨塊對上虛線（誤差在門檻內）即接正。
 * 鬆手沒對準，傷者會抖一下把骨頭推偏；試了三次還沒接正就失敗。
 * 專屬變化：每局隨機骨折部位，傷者抖動幅度不同（肋骨小、手臂中、腿骨大）。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const BONE_TOL = 0.035;
export const BONE_TRIES = 3;
const PULL_SPEED = 0.3;
const RANGE = 0.7;
const KINDS = [
    { id: 'ribs', amp: 0.04 },
    { id: 'arm', amp: 0.09 },
    { id: 'leg', amp: 0.15 },
] as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'clinic_wall', sprite: 'life/skill-art/popups/bonesetting', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'target', slot: 'target', shape: 'bone_target', source: 'vector', fx: 0, fy: 0.4, fw: 0.3, fh: 0.2, missingArt: '虛線' },
    { id: 'bone', slot: 'tool', shape: 'bone', source: 'vector', fx: 0, fy: 0.4, fw: 0.3, fh: 0.2, missingArt: '骨頭' },
    { id: 'flash', slot: 'feedback', shape: 'spark', source: 'vector', fx: 0.3, fy: 0.3, fw: 0.4, fh: 0.4, missingArt: '骨響閃光' },
];
const controls: PlayControl[] = [
    { id: 'pull_l', labelKey: 'life.play.bonesetting.pull_l', kind: 'hold', shape: 'hand', fx: 0.02, fy: 0.02, fw: 0.3, fh: 0.22 },
    { id: 'pull_r', labelKey: 'life.play.bonesetting.pull_r', kind: 'hold', shape: 'hand', fx: 0.68, fy: 0.02, fw: 0.3, fh: 0.22 },
];

export const BONE_DEF: SkillPlayDef = {
    skillId: 'bonesetting', nameKey: 'life.play.bonesetting.name', hintKey: 'life.play.bonesetting.hint',
    coreOp: '按住拉鈕牽引骨塊，對上虛線後鬆手判定',
    twist: '每局隨機骨折部位；傷者抖動幅度不同，鬆手沒對準會被推偏',
    expGame: 'medicine', durationSec: 30, art, controls,
};

class BoneSettingInstance implements SkillPlayInstance {
    private t = 0;
    private x: number;
    private readonly target: number;
    private readonly kind: (typeof KINDS)[number];
    private dir = 0;
    private attempts = 0;
    private flash = 0;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.kind = KINDS[Math.floor(rng() * KINDS.length) % KINDS.length];
        this.target = 0.2 + rng() * 0.5;
        this.x = this.target < 0.35 ? 0.55 + rng() * 0.1 : rng() * 0.12;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        this.x = Math.min(RANGE, Math.max(0, this.x + this.dir * PULL_SPEED * dt));
        if (this.t >= BONE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'pull_l') { if (down) this.dir = -1; else if (this.dir === -1) this.release(); return; }
        if (id === 'pull_r') { if (down) this.dir = 1; else if (this.dir === 1) this.release(); }
    }

    /** 鬆手判定：對準就接正；沒對準傷者抖動，推偏骨頭 */
    private release(): void {
        this.dir = 0;
        if (Math.abs(this.x - this.target) <= BONE_TOL) {
            this.flash = 0.3;
            this.finish('set');
            return;
        }
        this.attempts += 1;
        const push = this.attempts % 2 === 1 ? this.kind.amp : -this.kind.amp;
        this.x = Math.min(RANGE, Math.max(0, this.x + push));
        if (this.attempts >= BONE_TRIES) this.finish('tries');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'set') outcome = this.attempts <= 1 ? 'success' : 'draw';
        this.done = { outcome, bonusRatio: Math.max(0, 1 - this.attempts / BONE_TRIES), endedBy: why };
    }

    view(): PlayView {
        const shake = this.dir === 0 ? 0 : Math.sin(this.t * 25) * this.kind.amp * 0.2;
        const parts: PartState[] = [
            { id: 'target', dx: this.target },
            { id: 'bone', dx: this.x + shake },
            { id: 'flash', visible: this.flash > 0, value: this.flash / 0.3 },
        ];
        return {
            parts,
            statusKey: 'life.play.bonesetting.status', statusArgs: [String(BONE_TRIES - this.attempts), String(BONE_TRIES)],
            twistKey: `life.play.bonesetting.twist.${this.kind.id}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const BONE_ENTRY: SkillPlayEntry = { def: BONE_DEF, create: (rng) => new BoneSettingInstance(rng) };
