// @spec-source → 生活技能專屬玩法企劃表 beekeeping（養蜂的）；PROG-2-12013
/**
 * BeekeepingPlay — 養蜂「驅煙取蜜」
 * 按住煙燻器使蜜蜂安靜（安靜度上升）；安靜度會慢慢掉，蜜蜂越來越躁。安靜度低於一定值會被叮。
 * 蜜格出現時，安靜度到 0.6 以上才能取蜜；沒準備好就去取，蜜蜂會群起叮你。
 * 每取一次蜜蜂群都會躁起來，要再燻；沒有蜜格時亂伸手會被叮；燻過頭（安靜度過高）蜜格不會冒出來。
 * 專屬變化：隨機蜂群脾氣（溫馴慢躁、凶悍快躁）；蜜蜂被激怒會暴衝，被叮後要重新燻。
 */
import tuning from '../../../../../resources/data/skill-play-beekeeping.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const BEE_GOAL = 3;
export const BEE_CALM_OK = 0.6;
export const BEE_STING_LIMIT = 1;
const TEMPER = { gentle: tuning.temperGentle, wild: tuning.temperWild } as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'tea_table', sprite: 'life/skill-art/popups/beekeeping', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'hive', slot: 'target', shape: 'hive', source: 'vector', fx: 0.28, fy: 0.18, fw: 0.36, fh: 0.5, missingArt: '蜂箱（木箱，可見蜜格）' },
    { id: 'comb', slot: 'target', shape: 'honeycomb', source: 'vector', fx: 0.5, fy: 0.42, fw: 0.14, fh: 0.2, missingArt: '蜜格（六角蜂巢，滴著蜜）' },
    { id: 'calm', slot: 'target', shape: 'breath_gauge', source: 'vector', fx: 0.85, fy: 0.12, fw: 0.07, fh: 0.8, missingArt: '安靜度條' },
    { id: 'smoker', slot: 'tool', shape: 'smoker', source: 'vector', fx: 0.06, fy: 0.5, fw: 0.2, fh: 0.22, missingArt: '煙燻器（鐵皮罐，冒煙）' },
    { id: 'drip', slot: 'feedback', shape: 'honey_drip', source: 'vector', fx: 0.54, fy: 0.62, fw: 0.08, fh: 0.12, missingArt: '蜜滴（三幀）' },
];
const controls: PlayControl[] = [
    { id: 'smoke', labelKey: 'life.play.beekeeping.smoke', kind: 'hold', shape: 'smoker', fx: 0.05, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'gray' },
    { id: 'harvest', labelKey: 'life.play.beekeeping.harvest', kind: 'tap', shape: 'honeycomb', fx: 0.55, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'gold' },
];

export const BEE_DEF: SkillPlayDef = {
    skillId: 'beekeeping', nameKey: 'life.play.beekeeping.name', hintKey: 'life.play.beekeeping.hint2',
    coreOp: '按住燻煙讓蜜蜂安靜，蜜格出現且安靜夠時取蜜',
    twist: '隨機蜂群脾氣（溫馴慢躁、凶悍快躁）；被叮後要重新燻',
    expGame: 'medicine', durationSec: 40, art, controls,
};

class BeekeepingInstance implements SkillPlayInstance {
    private t = 0;
    private calm = 0.3;
    private combTimer: number;
    private combReady = false;
    private combLife = 0;
    private collected = 0;
    private stings = 0;
    private stingFlash = 0;
    private harvestFlash = 0;
    private smoking = false;
    private readonly temper: keyof typeof TEMPER;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        this.temper = rng() < 0.5 ? 'gentle' : 'wild';
        this.combTimer = 2 + rng() * 2;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.stingFlash = Math.max(0, this.stingFlash - dt);
        this.harvestFlash = Math.max(0, this.harvestFlash - dt);
        this.calm = clamp(this.calm + (this.smoking ? 0.35 : 0) * dt - TEMPER[this.temper] * dt, 0, 1);
        if (this.combReady) {
            this.combLife -= dt;
            if (this.combLife <= 0) { this.combReady = false; this.combTimer = 3; }
        } else if (this.calm < tuning.overSmokeCalm) {
            this.combTimer -= dt;
            if (this.combTimer <= 0) { this.combReady = true; this.combLife = tuning.combLife; }
        }
        if (this.calm <= 0.15) this.sting();
        if (this.collected >= BEE_GOAL) this.finish(this.stings <= BEE_STING_LIMIT ? 'clear' : 'stung');
        else if (this.stings > BEE_STING_LIMIT + 1) this.finish('swarm');
        else if (this.t >= BEE_DEF.durationSec) this.finish('timeout');
    }

    private sting(): void {
        this.stings += 1;
        this.stingFlash = 0.6;
        this.calm = 0.55;
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'smoke') this.smoking = down;
        else if (id === 'harvest' && down && !this.combReady) this.sting(); // 沒有蜜格亂伸手：被叮
        else if (id === 'harvest' && down) {
            if (this.calm >= BEE_CALM_OK) {
                this.collected += 1;
                this.combReady = false;
                this.combTimer = 2.5;
                this.harvestFlash = 0.8;
                this.calm = Math.max(0, this.calm - tuning.harvestCalmCost);
            } else {
                this.sting();
            }
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'stung') outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.stings / 3, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'comb', visible: this.combReady, value: this.combLife / tuning.combLife, tint: this.calm >= BEE_CALM_OK ? 'good' : 'bad' },
            { id: 'calm', value: this.calm, tint: this.calm >= tuning.overSmokeCalm ? 'hot' : this.calm >= BEE_CALM_OK ? 'good' : 'bad' },
            { id: 'smoker', dx: this.smoking ? 0.03 * Math.sin(this.t * 14) : 0, tint: this.smoking ? 'gray' : 'none' },
            { id: 'drip', visible: this.harvestFlash > 0 || this.stingFlash > 0, tint: this.stingFlash > 0 ? 'bad' : 'gold' },
        ];
        return {
            parts,
            statusKey: 'life.play.beekeeping.status', statusArgs: [String(this.collected), String(BEE_GOAL), String(this.stings)],
            twistKey: `life.play.beekeeping.twist.${this.temper}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const BEE_ENTRY: SkillPlayEntry = { def: BEE_DEF, create: (rng) => new BeekeepingInstance(rng) };
