// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547)；使用者要求彩圈爆發演出（PROG-2-11272）
/**
 * AcademyTrainFxLayer — 訓練演出（彩圈爆發／一般跳字／失手），可點擊跳過
 *
 * 所有動畫都是「經過時間 t 的函式」，由 update 重畫；跳過就是直接結束。
 * 光束、光環、火花節點建一次後重用（手機記憶體與 GC），數量上限見 MAX_*。
 *
 * Unity 對照：像一個物件池化的 Timeline 演出 Canvas，蓋在畫面最上層攔截點擊。
 */
import { _decorator, BlockInputEvents, Component, Graphics, Node, Sprite, UITransform, Vec3, Widget } from 'cc';
import type { TrainFxScript } from './AcademyStageView';
import { childGraphics, childLabel, childNode, childSprite, colorOf, fxFrame, hueColor, opacityOf, STAGE_COLORS, type FxTextureKind } from './AcademyStageNodes';

const { ccclass } = _decorator;

const MAX_SPARKS = 72;
const MAX_RAYS = 18;
const MAX_RINGS = 3;
/** 點擊跳過前的最短播放時間，避免同一下點擊就關掉 */
const SKIP_GUARD_SEC = 0.25;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeOut = (v: number): number => 1 - Math.pow(1 - clamp01(v), 3);
/** 固定序列的假亂數：同一顆火花每格軌跡一致 */
const noise = (i: number, salt: number): number => {
    const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
};

@ccclass('AcademyTrainFxLayer')
export class AcademyTrainFxLayer extends Component {
    private _script: TrainFxScript | null = null;
    private _time = 0;
    private _shakeTarget: Node | null = null;
    private _shakeOrigin = new Vec3();
    private _bound = false;
    // 建一次、反覆使用：避免每幀 getChildByName（字串重組）與重設貼圖／尺寸
    private _dim: Graphics | null = null;
    private _flash: Graphics | null = null;
    private _core: Sprite | null = null;
    private _rays: Sprite[] = [];
    private _rings: Sprite[] = [];
    private _sparks: Sprite[] = [];
    private _textRoot: Node | null = null;
    private _textOpacity: ReturnType<typeof opacityOf> | null = null;
    /** 遮罩上一次畫的內容（顏色＋透明度＋尺寸）；沒變就不重畫 Graphics */
    private _veilKeys = new Map<Graphics, string>();
    private _uiTf: UITransform | null = null;

    public play(script: TrainFxScript, shakeTarget: Node | null): void {
        this.stop();
        this._script = script;
        this._time = 0;
        this._shakeTarget = shakeTarget;
        if (shakeTarget) this._shakeOrigin = shakeTarget.position.clone();
        this._build();
        this._veilKeys.clear();
        this.node.active = true;
        this.node.setSiblingIndex(this.node.parent!.children.length - 1);
        this._render(0);
    }

    public stop(): void {
        if (this._shakeTarget?.isValid && this._script) this._shakeTarget.setPosition(this._shakeOrigin);
        this._script = null;
        this._shakeTarget = null;
        this.node.active = false;
    }

    public get playing(): boolean {
        return this._script !== null;
    }

    protected update(dt: number): void {
        const script = this._script;
        if (!script) return;
        this._time += dt;
        if (this._time >= script.durationSec) {
            // 結束前先畫最後一格，讓數字停在終值（與五維卡一致）再隱藏
            this._render(script.durationSec);
            this.stop();
            return;
        }
        this._render(this._time);
    }

    private _skip(): void {
        if (this._script && this._time >= SKIP_GUARD_SEC) this.stop();
    }

    private _size(): { w: number; h: number } {
        // 快取的 UITransform 若已失效（節點被銷毀重建）就重新查找
        if (this._uiTf?.isValid === false) this._uiTf = null;
        const tf = this._uiTf ?? (this._uiTf = this.node.getComponent(UITransform)!);
        return { w: tf.width, h: tf.height };
    }

    private _build(): void {
        const parentTf = this.node.parent!.getComponent(UITransform)!;
        this.node.getComponent(UITransform)!.setContentSize(parentTf.width, parentTf.height);
        if (!this.node.getComponent(Widget)) {
            const widget = this.node.addComponent(Widget);
            widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        }
        if (!this._bound) {
            this._bound = true;
            this.node.addComponent(BlockInputEvents);
            this.node.on(Node.EventType.TOUCH_END, this._skip, this);
        }
        this._resolve();
    }

    /** 重新查找（或補建）所有子節點並清掉遮罩 dirty 快取，強制下一幀重畫 */
    private _resolve(): void {
        // 建立順序即繪製順序
        this._dim = childGraphics(this.node, 'Dim');
        this._rays = [];
        for (let i = 0; i < MAX_RAYS; i++) {
            const ray = this._sprite(`Ray${i}`, 'ray', 110, 1100);
            ray.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
            this._rays.push(ray);
        }
        this._core = this._sprite('Core', 'glow', 600, 600);
        this._rings = [];
        for (let i = 0; i < MAX_RINGS; i++) this._rings.push(this._sprite(`Ring${i}`, 'ring', 500, 500));
        this._sparks = [];
        for (let i = 0; i < MAX_SPARKS; i++) this._sparks.push(this._sprite(`Spark${i}`, 'spark', 60, 60));
        this._flash = childGraphics(this.node, 'Flash');
        this._textRoot = childNode(this.node, 'Text');
        this._textOpacity = opacityOf(this._textRoot);
        this._uiTf = null;
        this._veilKeys.clear();
    }

    /** 快取的節點任一失效（isValid 為 false）就需要重新查找 */
    private _cacheInvalid(): boolean {
        const dead = (n: { isValid?: boolean } | null): boolean => !n || n.isValid === false;
        return dead(this._dim) || dead(this._flash) || dead(this._core) || dead(this._textRoot)
            || this._rays.some(dead) || this._rings.some(dead) || this._sparks.some(dead);
    }

    private _sprite(name: string, kind: FxTextureKind, w: number, h: number): Sprite {
        return childSprite(this.node, name, fxFrame(kind), w, h);
    }

    private _veil(g: Graphics, hex: string, alpha: number): void {
        const { w, h } = this._size();
        const a = alpha <= 1 ? 0 : Math.round(alpha);
        // dirty flag：顏色、透明度、尺寸都沒變就不 clear／重新三角化
        const key = a === 0 ? 'off' : `${hex}|${a}|${w}|${h}`;
        if (this._veilKeys.get(g) === key) return;
        this._veilKeys.set(g, key);
        g.clear();
        if (a === 0) return;
        g.fillColor = colorOf(hex, a);
        g.rect(-w, -h, w * 2, h * 2);
        g.fill();
    }

    private _render(t: number): void {
        const script = this._script!;
        // 使用快取節點前先確認有效；失效就重新查找並設 dirty（_resolve 會清掉遮罩快取）
        if (this._cacheInvalid()) this._resolve();
        const { w, h } = this._size();
        const progress = t / script.durationSec;
        const fadeOut = clamp01((1 - progress) / 0.18);
        const rainbow = script.tier === 'rainbow';
        const fail = script.tier === 'fail';

        this._veil(this._dim!, fail ? '#1B0A10' : '#07050F', (rainbow ? 190 : fail ? 150 : 40) * fadeOut);
        this._veil(this._flash!, '#FFFFFF', rainbow ? 230 * clamp01(1 - t / 0.28) : 0);

        const core = this._core!;
        const coreScale = rainbow ? 0.6 + 1.5 * easeOut(t / 0.5) + 0.08 * Math.sin(t * 14) : 0.5 + 0.4 * easeOut(t / 0.3);
        core.node.setScale(coreScale, coreScale, 1);
        core.color = fail ? colorOf('#5B6C99', 150 * fadeOut) : rainbow ? colorOf('#FFF3C4', 235 * fadeOut) : colorOf('#FFD77A', 130 * fadeOut);

        for (let i = 0; i < MAX_RAYS; i++) {
            const ray = this._rays[i];
            ray.node.active = i < script.rays;
            if (!ray.node.active) continue;
            ray.node.angle = (360 / script.rays) * i + t * 38;
            const grow = easeOut((t - 0.05) / 0.45);
            ray.node.setScale((i % 2 ? 0.55 : 1) * (0.7 + 0.3 * Math.sin(t * 9 + i)), grow * (0.8 + 0.4 * noise(i, 1)), 1);
            ray.color = hueColor((360 / script.rays) * i + t * 120, Math.round(215 * fadeOut));
        }

        for (let i = 0; i < MAX_RINGS; i++) {
            const ring = this._rings[i];
            const local = (t - i * 0.2) / (rainbow ? 1.1 : 0.6);
            ring.node.active = i < script.rings && local > 0 && local < 1;
            if (!ring.node.active) continue;
            const s = 0.15 + easeOut(local) * (rainbow ? 4.2 : 1.1);
            ring.node.setScale(s, s, 1);
            ring.node.angle = i * 60 + t * 80;
            ring.color = colorOf('#FFFFFF', Math.round(255 * (1 - local)));
        }

        for (let i = 0; i < MAX_SPARKS; i++) {
            const spark = this._sparks[i];
            spark.node.active = i < script.sparks;
            if (!spark.node.active) continue;
            const delay = noise(i, 2) * 0.18;
            const life = Math.max(0, t - delay);
            const angle = noise(i, 3) * Math.PI * 2;
            const reach = (rainbow ? 260 + noise(i, 4) * w * 0.36 : 80 + noise(i, 4) * 150);
            const dist = easeOut(life / (rainbow ? 1.0 : 0.6)) * reach;
            // 失手：灰藍碎屑往下掉；其他：向外噴出後略受重力
            const x = Math.cos(angle) * dist;
            const y = fail ? 40 - 260 * life * life - noise(i, 5) * 60 : Math.sin(angle) * dist * 0.75 - 120 * life * life;
            spark.node.setPosition(x, y, 0);
            const s = (0.5 + noise(i, 6) * (rainbow ? 1.5 : 0.7)) * (1 - progress * 0.6);
            spark.node.setScale(s, s, 1);
            spark.node.angle = life * 160 * (noise(i, 7) - 0.5);
            const alpha = Math.round(255 * fadeOut * clamp01(life * 12));
            spark.color = fail ? colorOf('#8292BD', alpha) : rainbow ? hueColor(noise(i, 8) * 360, alpha) : colorOf('#FFE08A', alpha);
        }

        this._renderText(script, t, h, fadeOut);

        if (this._shakeTarget?.isValid) {
            const strength = script.shakePx * clamp01(1 - t / 0.6);
            this._shakeTarget.setPosition(
                this._shakeOrigin.x + Math.sin(t * 91) * strength,
                this._shakeOrigin.y + Math.cos(t * 77) * strength * 0.6,
                this._shakeOrigin.z,
            );
        }
    }

    private _renderText(script: TrainFxScript, t: number, h: number, fadeOut: number): void {
        const root = this._textRoot!;
        this._textOpacity!.opacity = Math.round(255 * fadeOut);
        const rainbow = script.tier === 'rainbow';
        const fail = script.tier === 'fail';
        const pop = (delay: number): number => {
            const p = clamp01((t - delay) / 0.22);
            return p <= 0 ? 0 : 1 + (1 - p) * 1.1;
        };
        const place = (name: string, text: string, size: number, hex: string, y: number, scale: number): void => {
            const label = childLabel(root, name, size, hex);
            label.fontSize = size;
            label.lineHeight = Math.round(size * 1.2);
            label.string = text;
            label.node.setPosition(0, y, 0);
            label.node.active = scale > 0;
            label.node.setScale(scale, scale, 1);
        };
        const titleSize = rainbow ? 120 : fail ? 76 : 52;
        place('Title', script.title, titleSize, rainbow ? '#FFE45C' : fail ? '#AEBBE0' : STAGE_COLORS.text,
            h * (rainbow ? 0.22 : 0.14) - (fail ? 40 * easeOut(t / 0.5) : 0), pop(rainbow ? 0.12 : 0));
        if (rainbow) {
            const title = childLabel(root, 'Title', titleSize, '#FFE45C');
            title.color = hueColor(45 + 25 * Math.sin(t * 8));
        }
        const rolled = Math.round(script.gain * easeOut((t - 0.25) / (rainbow ? 0.9 : 0.35)));
        const value = Math.round(script.from + (script.to - script.from) * easeOut((t - 0.25) / (rainbow ? 0.9 : 0.35)));
        place('Gain', fail ? '' : `${script.statLabel} +${rolled}`, rainbow ? 170 : 92, rainbow ? '#FFFFFF' : STAGE_COLORS.good,
            -h * (rainbow ? 0.02 : 0.0), fail ? 0 : pop(rainbow ? 0.25 : 0.05));
        place('Value', fail ? '' : `${script.from} → ${value}`, rainbow ? 60 : 40, STAGE_COLORS.gold,
            // 數值列放在主數字上方，不壓五維評級卡（卡片在畫面中央以下）
            h * (rainbow ? 0.11 : 0.08), fail || t < 0.25 ? 0 : 1);
        place('Notes', script.notes.join('　'), 40, STAGE_COLORS.friend, -h * 0.28, script.notes.length && t > 0.5 ? 1 : 0);
        // 獲得跳字：由下往上彈出
        place('Reward', script.reward, 34, STAGE_COLORS.gold, -h * 0.34 - 36 * (1 - easeOut((t - 0.2) / 0.4)), script.reward ? pop(0.2) : 0);
        place('Skip', script.skipText, 28, STAGE_COLORS.dim, -h * 0.4, t > SKIP_GUARD_SEC ? 1 : 0);
    }
}
