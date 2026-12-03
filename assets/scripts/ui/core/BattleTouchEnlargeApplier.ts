// @spec-source → docs/主戰場UI規格書.md（PROG-2-10634 小螢幕操作介面放大）
/**
 * BattleTouchEnlargeApplier — 把 core/systems/BattleTouchEnlarge 的倍率套到 composite 節點群上。
 *
 * 做法：群組根節點改錨點（縮放中心）後整群等比放大；不改子節點位置與尺寸，不新建節點，不增加貼圖。
 * 進入小螢幕門檻時套用，離開門檻（例如 1920x1080）時還原原錨點與原縮放，保證大螢幕與修改前一致。
 * 螢幕尺寸沒變時不重算（以尺寸簽名判斷）。
 */
import { JsonAsset, Node, UITransform, Vec3, Widget, resources, view, ResolutionPolicy } from 'cc';
import {
    BATTLE_TOUCH_ENLARGE_PATH,
    BattleTouchEnlargeConfig,
    DEFAULT_BATTLE_TOUCH_ENLARGE,
    TouchEnlargeGroup,
    computeTouchEnlargeScale,
    groupsFor,
    isTouchEnlargeActive,
    parseBattleTouchEnlargeConfig,
} from '../../core/systems/BattleTouchEnlarge';
import { designToScreenScale } from './TouchTargetMin';
import { pickResolutionPolicy } from './AdaptiveResolution';

interface SavedGroupState {
    anchorX: number;
    anchorY: number;
    scale: number;
}

/** 在節點樹內以名稱深度優先尋找（找不到回傳 null） */
export function findNodeDeep(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const child of root.children) {
        const hit = findNodeDeep(child, name);
        if (hit) return hit;
    }
    return null;
}

export class BattleTouchEnlargeApplier {
    private _cfg: BattleTouchEnlargeConfig = DEFAULT_BATTLE_TOUCH_ENLARGE;
    private _signature = '';
    private readonly _saved = new Map<Node, SavedGroupState>();

    constructor(private readonly _owner: string) {}

    /** 讀取資料檔（缺檔時沿用預設，不丟例外） */
    load(): void {
        resources.load(BATTLE_TOUCH_ENLARGE_PATH, JsonAsset, (err, asset) => {
            if (err || !asset) return;
            this._cfg = parseBattleTouchEnlargeConfig(asset.json);
            this._signature = '';
        });
    }

    /** 每幀可呼叫；只有畫面尺寸或資料變更時才真的重算 */
    refresh(host: Node): void {
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const sig = `${frame.width.toFixed(1)}x${frame.height.toFixed(1)}/${design.width}x${design.height}/${this._cfg.activeBelowScale}`;
        if (sig === this._signature) return;

        const fixedWidth = pickResolutionPolicy(frame.width, frame.height, design.width, design.height) === ResolutionPolicy.FIXED_WIDTH;
        const screenScale = designToScreenScale(frame.width, frame.height, design.width, design.height, fixedWidth);
        const active = isTouchEnlargeActive(screenScale, this._cfg);

        // 節點尚未建好（composite 還在 mount）時不記下簽名，下一幀再試，避免永遠漏套
        let missing = false;
        for (const group of groupsFor(this._cfg, this._owner)) {
            const node = findNodeDeep(host, group.node);
            if (!node) { missing = true; continue; }
            if (!active) {
                this._restore(node);
                continue;
            }
            this._apply(node, group, screenScale);
        }
        if (!missing) this._signature = sig;
    }

    private _apply(node: Node, group: TouchEnlargeGroup, screenScale: number): void {
        const ut = node.getComponent(UITransform);
        if (!ut) return;
        if (!this._saved.has(node)) {
            this._saved.set(node, { anchorX: ut.anchorX, anchorY: ut.anchorY, scale: node.scale.x });
        }
        const smallest = this._smallestChildSide(node, group.minChildren);
        const k = computeTouchEnlargeScale(screenScale, smallest, this._cfg, group.maxScale);
        // 錨點改為群組指定的縮放中心，再讓 Widget 依新錨點重新對齊（位置仍由原錨定義）
        if (ut.anchorX !== group.anchor[0] || ut.anchorY !== group.anchor[1]) {
            ut.setAnchorPoint(group.anchor[0], group.anchor[1]);
            node.getComponent(Widget)?.updateAlignment();
        }
        node.setScale(new Vec3(k, k, 1));
    }

    private _restore(node: Node): void {
        const saved = this._saved.get(node);
        if (!saved) return;
        const ut = node.getComponent(UITransform);
        if (ut && (ut.anchorX !== saved.anchorX || ut.anchorY !== saved.anchorY)) {
            ut.setAnchorPoint(saved.anchorX, saved.anchorY);
            node.getComponent(Widget)?.updateAlignment();
        }
        node.setScale(new Vec3(saved.scale, saved.scale, 1));
        this._saved.delete(node);
    }

    /** 群內最小邊的設計尺寸（取 minChildren 中能找到者；找不到回傳 0 → 不放大） */
    private _smallestChildSide(host: Node | null, names: string[]): number {
        if (!host) return 0;
        let smallest = Number.POSITIVE_INFINITY;
        for (const name of names) {
            const child = findNodeDeep(host, name);
            const ut = child?.getComponent(UITransform);
            if (!ut) continue;
            const side = Math.min(ut.width, ut.height);
            if (side > 0 && side < smallest) smallest = side;
        }
        return Number.isFinite(smallest) ? smallest : 0;
    }
}
