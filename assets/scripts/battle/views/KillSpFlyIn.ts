/**
 * KillSpFlyIn — 擊殺敵方單位時，從死亡位置飛出 1～3 顆光點沿弧線飛入 SP 條，抵達時 SP 條微脈動。
 *
 * 全部畫在「同一個」Graphics 節點上（整場只建一次、閒置時不跑每幀繪製）；光點槽位上限 6（見 KillSpFlyPlan）。
 * 「減少動態」或低畫質（手機）時只做 SP 條脈動，不飛光點。參數在 data/battle-kill-sp-fly.json。
 * 座標是畫面層（uiRoot）座標，與 BattleJuiceFx 同一套。
 */
import { Color, Graphics, Node, Tween, UIOpacity, UITransform, Vec3, isValid, sys, tween } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { killSpTarget } from '../shared/KillSpTargetRegistry';
import { killSpPulsePlan } from '../shared/ReduceMotionGate';
import {
    DEFAULT_KILL_SP_FLY,
    KillSpFlyConfig,
    KillSpPulseBase,
    KillSpSlotPool,
    Point2,
    parseKillSpFlyConfig,
    killSpParticleCount,
    resolveKillSpMode,
    sampleKillSpPath,
} from '../shared/KillSpFlyPlan';

/** 同一擊殺內，光點依序錯開出發的間隔（秒）。 */
const STAGGER_SEC = 0.05;

interface Particle {
    active: boolean;
    t: number;
    /** 出發前的延遲（錯開用），小於 0 時尚未開始飛。 */
    delay: number;
    dur: number;
    from: Point2;
    to: Point2;
}

/** 擊殺飛入的抵達點與脈動對象取自 killSpTarget（沒登記就略過，不影響戰鬥）。 */
export class KillSpFlyIn {
    private cfg: KillSpFlyConfig = DEFAULT_KILL_SP_FLY;
    private node: Node | null = null;
    private g: Graphics | null = null;
    private readonly pool: KillSpSlotPool;
    private readonly parts: Particle[] = [];
    private readonly tmp: Point2 = { x: 0, y: 0 };
    private readonly color = new Color();
    private dirty = false;
    /** 光點全部飛完後才觸發的脈動倒數（只脈動、不飛時為 flightSec）；< 0 代表沒有待脈動。 */
    private pulseIn = -1;
    private readonly pulseBase = new KillSpPulseBase();
    private readonly isMobile = sys.isMobile;

    constructor(private readonly getParent: () => Node | null, private readonly layer: () => number) {
        this.pool = new KillSpSlotPool(DEFAULT_KILL_SP_FLY.maxActive);
        for (let i = 0; i < this.pool.capacity; i++) {
            this.parts.push({ active: false, t: 0, delay: 0, dur: 1, from: { x: 0, y: 0 }, to: { x: 0, y: 0 } });
        }
    }

    /** 讀 data/battle-kill-sp-fly.json；讀不到沿用預設（不影響戰鬥）。 */
    public async loadConfig(): Promise<void> {
        try {
            const raw = await services().resource.loadJson<unknown>('data/battle-kill-sp-fly', { tags: ['battle'] });
            this.setConfig(parseKillSpFlyConfig(raw));
        } catch {
            this.setConfig(parseKillSpFlyConfig(null));
        }
    }

    public setConfig(cfg: KillSpFlyConfig): void {
        this.cfg = cfg;
        this.pool.reset();
        for (const p of this.parts) p.active = false;
    }

    /**
     * 擊殺入口。(fromX, fromY) 為死亡位置、(toX, toY) 為 SP 條位置（皆為 uiRoot 座標）。
     * 回傳本次實際飛出的光點數（降級為只脈動時為 0）。
     */
    public playKill(fromX: number, fromY: number, toX: number, toY: number, rand: () => number = Math.random): number {
        const mode = resolveKillSpMode(this.cfg, { reduceMotion: loadReduceMotionPref(), lowQuality: this.isMobile });
        if (mode === 'off') return 0;

        let spawned = 0;
        if (mode === 'full') {
            const n = killSpParticleCount(this.cfg, rand);
            for (let i = 0; i < n; i++) {
                if (this.pool.active >= this.cfg.maxActive) break;
                const slot = this.pool.acquire();
                if (slot < 0) break;
                const p = this.parts[slot];
                const ang = rand() * Math.PI * 2;
                const r = rand() * this.cfg.spreadPx;
                p.active = true;
                p.t = 0;
                p.delay = i * STAGGER_SEC;
                p.dur = this.cfg.flightSec;
                p.from.x = fromX + Math.cos(ang) * r;
                p.from.y = fromY + Math.sin(ang) * r;
                p.to.x = toX;
                p.to.y = toY;
                spawned++;
            }
        }
        // 脈動排在最後一顆光點抵達時；只脈動模式則等一個飛行時長後直接脈動
        const lastArrive = spawned > 0 ? (spawned - 1) * STAGGER_SEC + this.cfg.flightSec : this.cfg.flightSec;
        this.pulseIn = Math.max(this.pulseIn, lastArrive);
        return spawned;
    }

    /** 每幀推進（由 UnitRenderer.update 呼叫）。閒置時不做任何繪製。 */
    public update(dt: number): void {
        if (this.pool.active === 0 && this.pulseIn < 0) {
            if (this.dirty && this.g) { this.g.clear(); this.dirty = false; }
            return;
        }
        if (this.pulseIn >= 0) {
            this.pulseIn -= dt;
            if (this.pulseIn < 0) { this.pulseIn = -1; this.pulseSpBar(); }
        }
        if (this.pool.active === 0) {
            if (this.dirty && this.g) { this.g.clear(); this.dirty = false; }
            return;
        }
        const g = this.ensureGraphics();
        if (!g) return;
        g.clear();
        const size = this.cfg.sizePx;
        const [r, gr, b] = this.cfg.color;
        for (let i = 0; i < this.parts.length; i++) {
            const p = this.parts[i];
            if (!p.active) continue;
            p.t += dt;
            if (p.t < p.delay) continue;
            const u = (p.t - p.delay) / p.dur;
            if (u >= 1) {
                p.active = false;
                this.pool.release(i);
                continue;
            }
            sampleKillSpPath(u, p.from, p.to, this.cfg.arcHeightPx, this.tmp);
            // 出發時淡入、接近 SP 條時縮小淡出
            const alpha = Math.min(1, u * 5) * (1 - Math.max(0, (u - 0.8) / 0.2));
            const rad = size * (1 - 0.4 * u);
            this.color.set(r, gr, b, Math.round(255 * alpha * 0.3));
            g.fillColor = this.color;
            g.circle(this.tmp.x, this.tmp.y, rad * 2.2);
            g.fill();
            this.color.set(r, gr, b, Math.round(255 * alpha));
            g.fillColor = this.color;
            g.circle(this.tmp.x, this.tmp.y, rad);
            g.fill();
        }
        this.dirty = true;
    }

    /**
     * SP 條微脈動：放大再縮回。基準 scale 只記錄一次（見 KillSpPulseBase）；
     * 每次脈動前先停掉該節點上的舊 tween 並還原基準，連續擊殺不會累積放大。
     */
    private pulseSpBar(): void {
        const target = killSpTarget.node;
        if (!target || !isValid(target)) return;
        const plan = killSpPulsePlan(this.cfg.pulse.scale, this.cfg.pulse.sec, loadReduceMotionPref());
        if (plan.kind === 'fadeIn') {
            // 減少動態：不縮放，只做一次淡亮（PROG-2-11096）
            let op = target.getComponent(UIOpacity);
            if (!op) op = target.addComponent(UIOpacity);
            Tween.stopAllByTarget(op);
            op.opacity = Math.round(255 * plan.from);
            tween(op).to(plan.sec, { opacity: 255 }, { easing: 'sineOut' }).start();
            return;
        }
        const b = this.pulseBase.baseFor(target, target.scale);
        Tween.stopAllByTarget(target);
        target.setScale(b.x, b.y, b.z);
        const base = new Vec3(b.x, b.y, b.z);
        const k = this.cfg.pulse.scale;
        const half = this.cfg.pulse.sec / 2;
        const big = new Vec3(base.x * k, base.y * k, base.z);
        tween(target)
            .to(half, { scale: big }, { easing: 'sineOut' })
            .to(half, { scale: base }, { easing: 'sineIn' })
            .start();
    }

    private ensureGraphics(): Graphics | null {
        if (this.g && this.node && isValid(this.node)) return this.g;
        const parent = this.getParent();
        if (!parent) return null;
        const node = new Node('KillSpFly');
        node.layer = this.layer();
        parent.addChild(node);
        const tf = node.addComponent(UITransform);
        const ptf = parent.getComponent(UITransform);
        if (ptf) tf.setContentSize(ptf.contentSize);
        this.node = node;
        this.g = node.addComponent(Graphics);
        return this.g;
    }
}
