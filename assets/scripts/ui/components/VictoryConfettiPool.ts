// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §3 慶祝演出、實作卡 PROG-2-11577
import { Color, Graphics, Node, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { VICTORY_BURST_SEC, VICTORY_CONFETTI_COLORS, type VictoryConfettiSpec } from '../../core/systems/VictoryCelebrationPlan';

/** 節點預設尺寸；每次啟動依 spec 重設 */
const PIECE_W = 6;
const PIECE_H = 12;
const FADE_SEC = 0.35;

function hexColor(hex: string): Color {
    const n = parseInt(hex.slice(1), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, 255);
}

/**
 * 勝利彩帶節點池：掛在版面既有的 RibbonLayer 下，節點只增不減、用完回收到 free 清單重用，
 * 重開結算窗不再 new 節點（手機記憶體）；不新增貼圖，每片只是一個小 Graphics 色塊。
 */
export class VictoryConfettiPool {
    private _layer: Node | null = null;
    private readonly _free: Node[] = [];
    private readonly _active = new Set<Node>();
    private _created = 0;
    /** 本場建立節點上限（取計畫的最大粒子數；之後再放不會超過） */
    private _cap = 0;

    get activeCount(): number {
        return this._active.size;
    }

    get createdCount(): number {
        return this._created;
    }

    /** 放出一批彩帶；超過節點池上限的略過。回傳實際啟動數。 */
    play(layer: Node, specs: readonly VictoryConfettiSpec[], cap: number): number {
        if (this._layer !== layer) {
            this.recycleAll();
            this._layer = layer;
            this._free.length = 0;
            this._active.clear();
            this._created = 0;
        } else {
            this.recycleAll();
        }
        this._cap = Math.max(this._cap, cap);
        const ui = layer.getComponent(UITransform);
        const width = ui?.width ?? 0;
        const height = ui?.height ?? 0;
        let started = 0;
        for (const spec of specs) {
            const node = this._free.pop() ?? this._create(layer);
            if (!node) break;
            this._launch(node, spec, width, height);
            started += 1;
        }
        return started;
    }

    /** 立刻收回全部（關窗、重播、跳過時） */
    recycleAll(): void {
        for (const node of Array.from(this._active)) this._release(node);
    }

    private _create(layer: Node): Node | null {
        if (this._created >= this._cap) return null;
        const node = new Node(`Confetti${this._created + 1}`);
        node.layer = layer.layer;
        node.addComponent(UITransform).setContentSize(PIECE_W, PIECE_H);
        node.addComponent(Graphics);
        node.addComponent(UIOpacity);
        layer.addChild(node);
        this._created += 1;
        return node;
    }

    private _launch(node: Node, spec: VictoryConfettiSpec, width: number, height: number): void {
        const g = node.getComponent(Graphics);
        node.getComponent(UITransform)?.setContentSize(spec.w, spec.h);
        if (g) {
            g.clear();
            g.fillColor = hexColor(VICTORY_CONFETTI_COLORS[spec.colorIndex % VICTORY_CONFETTI_COLORS.length]);
            g.rect(-spec.w / 2, -spec.h / 2, spec.w, spec.h);
            g.fill();
        }
        const opacity = node.getComponent(UIOpacity);
        if (opacity) opacity.opacity = 255;
        const x = (spec.x - 0.5) * width;
        this._active.add(node);
        tween(node).stop();
        node.active = true;
        if (spec.isStatic) {
            node.setPosition(x, height / 2 - spec.y * height, 0);
            node.angle = spec.x * 90 - 45;
            return;
        }
        const top = height / 2 + PIECE_H;
        const bottom = -height / 2 - PIECE_H;
        node.angle = 0;
        let t;
        if (spec.burst) {
            // 鞭炮炸開：先從標題兩側快速向外噴，再自然落下
            const y0 = height / 2 - spec.y * height;
            const bx = x + spec.burstDx;
            const by = y0 + spec.burstDy;
            const rest = Math.max(0.2, spec.fall - VICTORY_BURST_SEC);
            node.setPosition(x, y0, 0);
            t = tween(node)
                .delay(spec.delay)
                .to(VICTORY_BURST_SEC, { position: new Vec3(bx, by, 0), angle: spec.spin * 0.3 }, { easing: 'quadOut' })
                .to(rest, { position: new Vec3(bx + spec.sway, bottom, 0), angle: spec.spin }, { easing: 'quadIn' })
                .call(() => this._release(node));
        } else {
            node.setPosition(x, top, 0);
            const half = spec.fall / 2;
            t = tween(node)
                .delay(spec.delay)
                .to(half, { position: new Vec3(x + spec.sway, (top + bottom) / 2, 0), angle: spec.spin / 2 })
                .to(half, { position: new Vec3(x - spec.sway * 0.5, bottom, 0), angle: spec.spin })
                .call(() => this._release(node));
        }
        t.start();
        // 落到後半段逐漸淡出，避免硬切
        if (opacity) {
            tween(opacity)
                .delay(Math.max(0, spec.delay + spec.fall - FADE_SEC))
                .to(FADE_SEC, { opacity: 0 })
                .start();
        }
    }

    private _release(node: Node): void {
        tween(node).stop();
        const opacity = node.getComponent(UIOpacity);
        if (opacity) tween(opacity).stop();
        node.active = false;
        if (this._active.delete(node)) this._free.push(node);
    }
}
