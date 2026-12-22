// @spec-source → 生活技能專屬玩法企劃表 ferrying（撐船）；改版「斜拖撐篙」（總 PM 12/17 審過）
/**
 * FerryingPlay — 撐船「斜拖撐篙」
 * 手指往後（下方）斜拖放開＝撐一篙，船往反方向走。水流一直把船推偏，撞到漩渦或礁石掉一顆心（數值見設定檔）。
 * 沒撞到又對準渡口為成功；撞過一次或停得稍偏算平手；撞兩次、沒靠上渡口或逾時失敗，依走過的距離給小收穫。
 */
import tuning from '../../../../../resources/data/skill-play-ferrying.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const FERRY_HEARTS: number = tuning.hearts;
export const FERRY_HIT: number = tuning.hitRadius;
export const FERRY_DOCK_X = 0.6;
const DOCK_OK: number = tuning.dockOk;
const DOCK_NEAR: number = tuning.dockNear;
const COOLDOWN: number = tuning.cooldownSec;
const MIN_PULL = 0.06;
const CURRENT: { readonly calm: number; readonly strong: number } = { calm: tuning.currentCalm, strong: tuning.currentStrong };
/** 障礙在航程上的進度位置 */
export const FERRY_HAZARD_AT = [0.3, 0.52, 0.74] as const;
/** 船中心的畫面高度 */
const boatY = (progress: number): number => 0.14 + progress * 0.68;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'pond', sprite: 'life/skill-art/popups/ferrying', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'dock', slot: 'target', shape: 'dock', source: 'vector', fx: FERRY_DOCK_X - 0.1, fy: 0.86, fw: 0.2, fh: 0.12, missingArt: '渡口' },
    ...FERRY_HAZARD_AT.map((at, i): ArtPart => ({ id: `hazard${i}`, slot: 'target', shape: i === 1 ? 'knot' : 'whirlpool', source: 'vector', fx: 0.4, fy: boatY(at) - 0.06, fw: 0.2, fh: 0.12, missingArt: i === 1 ? '礁石' : '漩渦' })),
    { id: 'boat', slot: 'target', shape: 'boat', source: 'vector', fx: 0.4, fy: boatY(0) - 0.08, fw: 0.2, fh: 0.16, missingArt: '俯視小船' },
    { id: 'pole', slot: 'tool', shape: 'pole', source: 'vector', fx: 0.44, fy: boatY(0) - 0.14, fw: 0.12, fh: 0.2, missingArt: '竹篙' },
    { id: 'splash', slot: 'feedback', shape: 'splash', source: 'vector', fx: 0.36, fy: boatY(0) - 0.12, fw: 0.28, fh: 0.12, missingArt: '水花' },
];
const controls: PlayControl[] = [
    { id: 'river', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0, fw: 1, fh: 1 },
];

export const FERRY_DEF: SkillPlayDef = {
    skillId: 'ferrying', nameKey: 'life.play.ferrying.name', hintKey: 'life.play.ferry3.hint2',
    coreOp: '往後斜拖撐一篙，順著水流避開漩渦礁石靠上渡口',
    twist: '每局隨機水流方向強弱與障礙位置',
    expGame: 'fishing', durationSec: 40, art, controls,
};

class FerryingInstance implements SkillPlayInstance {
    private t = 0;
    private progress = 0;
    private x = 0.5;
    private hearts = FERRY_HEARTS;
    private cooldown = 0;
    private flash = 0;
    private readonly drift: number;
    private readonly strong: boolean;
    private readonly hazards: number[];
    private readonly passed = [false, false, false];
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.strong = rng() < 0.5;
        this.drift = (rng() < 0.5 ? -1 : 1) * CURRENT[this.strong ? 'strong' : 'calm'];
        this.hazards = FERRY_HAZARD_AT.map(() => 0.2 + rng() * 0.6);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.cooldown = Math.max(0, this.cooldown - dt);
        this.flash = Math.max(0, this.flash - dt);
        this.x = clamp(this.x + this.drift * dt, 0.1, 0.9);
        if (this.t >= FERRY_DEF.durationSec) this.finish('timeout');
    }

    press(): void { /* 只用拖曳 */ }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'river' || d.phase !== 'end' || this.cooldown > 0 || d.dy > -MIN_PULL) return;
        this.cooldown = COOLDOWN;
        this.flash = 0.3;
        const from = this.progress;
        this.progress = clamp(from + Math.min(0.4, -d.dy) * 0.45, 0, 1);
        const fromX = this.x;
        this.x = clamp(this.x - clamp(d.dx, -0.4, 0.4) * 0.5, 0.1, 0.9);
        for (let i = 0; i < FERRY_HAZARD_AT.length; i++) {
            const at = FERRY_HAZARD_AT[i];
            if (this.passed[i] || this.progress < at) continue;
            this.passed[i] = true;
            const u = clamp((at - from) / Math.max(0.001, this.progress - from), 0, 1);
            if (Math.abs(fromX + (this.x - fromX) * u - this.hazards[i]) < FERRY_HIT) {
                this.hearts -= 1;
                if (this.hearts <= 0) { this.finish('sunk'); return; }
            }
        }
        if (this.progress >= 1) {
            const off = Math.abs(this.x - FERRY_DOCK_X);
            this.finish(off <= DOCK_OK ? 'clear' : off <= DOCK_NEAR ? 'off' : 'drift');
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.hearts >= 2 ? 'success' : 'draw';
        else if (why === 'off') outcome = 'draw';
        const bonus = why === 'clear' ? this.hearts / FERRY_HEARTS : this.progress * 0.5;
        this.done = { outcome, bonusRatio: clamp(bonus, this.progress > 0 ? 0.1 : 0, 1), endedBy: why };
    }

    view(): PlayView {
        const bx = this.x - 0.5;
        const by = boatY(this.progress) - boatY(0);
        const parts: PartState[] = [
            { id: 'boat', dx: bx, dy: by, tint: this.hearts < 2 ? 'bad' : 'good' },
            { id: 'pole', dx: bx, dy: by },
            { id: 'splash', dx: bx, dy: by, visible: this.flash > 0 },
            ...this.hazards.map((h, i): PartState => ({ id: `hazard${i}`, dx: h - 0.5, tint: i === 1 ? 'gray' : 'none' })),
        ];
        return {
            parts,
            statusKey: 'life.play.ferry3.status', statusArgs: [String(Math.round(this.progress * 100)), String(this.hearts), String(FERRY_HEARTS)],
            twistKey: `life.play.ferry3.${this.drift < 0 ? 'left' : 'right'}_${this.strong ? 'strong' : 'calm'}`, twistArgs: [],
            progress: this.progress,
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FERRY_ENTRY: SkillPlayEntry = { def: FERRY_DEF, create: (rng) => new FerryingInstance(rng) };
