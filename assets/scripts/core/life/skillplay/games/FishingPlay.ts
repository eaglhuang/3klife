// @spec-source → 生活技能專屬玩法企劃表 fishing（釣魚）；PROG-2-12013
/**
 * FishingPlay — 釣魚「浮標追魚影」
 * 魚影在水裡上下游動；按住讓浮標上浮、放開下沉，把浮標罩住魚影就會累積「上鉤度」，離開會流失；
 * 上鉤度滿就釣到，掉到 0 魚就跑了。
 * 專屬變化：每局隨機一種魚（小魚亂竄、大魚慢但力大、鯉魚會突然衝刺）。
 */
import tuning from '../../../../../resources/data/skill-play-fishing.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const FISH_KINDS = [
    { id: 'small', speed: 0.55, jitter: 1.6, dash: 0 },
    { id: 'big', speed: 0.25, jitter: 0.6, dash: 0 },
    { id: 'carp', speed: 0.35, jitter: 0.9, dash: 0.35 },
] as const;
export const FISH_WINDOW: number = tuning.window;
const RISE: number = tuning.risePerSec;
const SINK: number = tuning.sinkPerSec;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'pond', sprite: 'life/skill-art/popups/fishing', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'lane', slot: 'target', shape: 'lane', source: 'vector', fx: 0.3, fy: 0.08, fw: 0.14, fh: 0.84 },
    { id: 'fish', slot: 'target', shape: 'fish_shadow', source: 'vector', fx: 0.32, fy: 0.08, fw: 0.1, fh: 0.12, missingArt: '魚影（小魚、大魚、鯉魚三種剪影，朝右）' },
    { id: 'bobber', slot: 'tool', shape: 'bobber', source: 'vector', partSprite: 'life/skill-art/play/bobber', fx: 0.31, fy: 0.08, fw: 0.12, fh: 0.18 },
    { id: 'ripple', slot: 'feedback', shape: 'ripple', source: 'vector', fx: 0.27, fy: 0.08, fw: 0.2, fh: 0.12, missingArt: '水波圈（三幀擴散）' },
    { id: 'catch', slot: 'target', shape: 'catch_gauge', source: 'vector', fx: 0.52, fy: 0.08, fw: 0.08, fh: 0.84 },
];
const controls: PlayControl[] = [
    { id: 'reel', labelKey: 'life.play.fishing.reel', kind: 'hold', shape: 'button', fx: 0.66, fy: 0.3, fw: 0.3, fh: 0.34, tint: 'gold' },
];

export const FISH_DEF: SkillPlayDef = {
    skillId: 'fishing', nameKey: 'life.play.fishing.name', hintKey: 'life.play.fishing.hint',
    coreOp: '按住讓浮標上浮、放開下沉，把浮標罩住魚影',
    twist: '隨機魚種（亂竄小魚／慢大魚／會衝刺的鯉魚）；罩住累積上鉤度，離開流失，歸零魚跑掉',
    expGame: 'fishing', durationSec: 30, art, controls,
};

class FishingInstance implements SkillPlayInstance {
    private t = 0;
    private bob = 0.5;
    private fish = 0.5;
    private fishV = 0;
    private target = 0.5;
    private retarget = 0;
    private dash = 0;
    private holding = false;
    private meter: number = tuning.startMeter; // 除以 drainPerSec 要 ≥5（開場至少 5 秒不失敗）
    private over = false;
    private done: PlayResult | null = null;
    private readonly kind: (typeof FISH_KINDS)[number];

    constructor(private readonly rng: () => number) {
        this.kind = FISH_KINDS[Math.floor(rng() * FISH_KINDS.length) % FISH_KINDS.length];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.retarget -= dt;
        if (this.retarget <= 0) {
            this.target = this.rng();
            this.retarget = 0.6 / this.kind.jitter + this.rng() * 0.8;
            if (this.kind.dash > 0 && this.rng() < this.kind.dash) this.dash = 0.4;
        }
        this.dash = Math.max(0, this.dash - dt);
        const sp = this.kind.speed * (this.dash > 0 ? 3 : 1);
        const dir = Math.sign(this.target - this.fish);
        this.fishV = dir * sp;
        this.fish = clamp(this.fish + this.fishV * dt, 0, 1);
        this.bob = clamp(this.bob + (this.holding ? RISE : -SINK) * dt, 0, 1);
        this.over = Math.abs(this.bob - this.fish) <= FISH_WINDOW;
        this.meter = clamp(this.meter + (this.over ? tuning.gainPerSec : -tuning.drainPerSec) * dt, 0, 1);
        if (this.meter >= 1) this.finish('clear');
        else if (this.meter <= 0) this.finish('escape');
        else if (this.t >= FISH_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (id === 'reel') this.holding = down;
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'timeout' && this.meter >= 0.6) outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.t / FISH_DEF.durationSec, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'fish', dy: this.fish * 0.7, tint: this.kind.id === 'small' ? 'item0' : this.kind.id === 'big' ? 'item1' : 'item2' },
            { id: 'bobber', dy: this.bob * 0.7 },
            { id: 'ripple', dy: this.bob * 0.7, visible: this.over, value: (this.t * 2) % 1 },
            { id: 'catch', value: this.meter, tint: this.over ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.fishing.status', statusArgs: [String(Math.round(this.meter * 100))],
            twistKey: `life.play.fishing.twist.${this.kind.id}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FISH_ENTRY: SkillPlayEntry = { def: FISH_DEF, create: (rng) => new FishingInstance(rng) };
