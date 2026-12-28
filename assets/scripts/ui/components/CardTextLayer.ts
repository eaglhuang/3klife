/**
 * CardTextLayer — 卡片文字搬到共用文字層（避免文字打斷合批）
 *
 * 一張卡一個實例。attach 後，卡子樹裡所有帶 Label 的節點會搬到 textLayer（排在所有卡之後），
 * 位置與縮放依卡的 worldPosition／worldScale 每幀 sync 回去，所以視覺上仍貼在卡上。
 * 卡片節點、底圖、圖示、觸控區都不動。
 *
 * 限制：只跟隨 worldPosition／worldScale，不跟隨旋轉（虎符卡沒有旋轉）。
 */
import { Label, Node, Sprite, UIOpacity, Vec3, Widget } from 'cc';

interface TextRecord {
    node: Node;
    parent: Node;
    siblingIndex: number;
    /** 文字節點自己的 active 旗標（detach 時還原） */
    active: boolean;
    /** 文字在卡座標系內的位置（以卡的 worldPosition／worldScale 為單位） */
    rel: Vec3;
    /** 文字相對卡的縮放比 */
    relScale: Vec3;
    /** 文字節點原本的本地位置／縮放（相對原父節點）；attach 前記下，detach 時還原。
     *  搬移時 setParent 不改本地值，sync 寫的是本地值（相對文字層），不還原的話文字會跑掉 */
    pos: Vec3;
    scale: Vec3;
    /** 文字自己（不含卡）的透明度鏈 */
    ownAlpha: number;
    /** 文字節點原本是否有 UIOpacity；沒有的話 detach 時移除我們加的 */
    hadUI: boolean;
    origOpacity: number;
    widget: Widget | null;
    widgetWasEnabled: boolean;
    /** 文字在遮罩之下（遮罩蓋得到它）：sync 依遮罩透明度調暗；遮罩之上的字維持原亮度 */
    underMask: boolean;
}

/** 卡子樹內（不含卡自己）所有帶 Label 的節點，深度優先 */
function collectLabelNodes(card: Node, out: Node[] = []): Node[] {
    for (const child of card.children) {
        if (child.getComponent(Label)) out.push(child);
        collectLabelNodes(child, out);
    }
    return out;
}

/** 卡子樹的前序走訪（與繪製順序一致：父在前，兄弟依序） */
function preorder(card: Node, out: Node[] = []): Node[] {
    out.push(card);
    for (const c of card.children) preorder(c, out);
    return out;
}

/** 從 from 往上乘透明度，遇到 stop（不含）為止 */
function chainOpacity(from: Node, stop: Node | null): number {
    let alpha = 1;
    for (let n: Node | null = from; n && n !== stop; n = n.parent) {
        const uo = n.getComponent(UIOpacity);
        if (uo) alpha *= uo.opacity / 255;
    }
    return alpha;
}

const nz = (v: number): number => (v === 0 ? 1 : v);

export class CardTextLayer {
    private _card: Node | null = null;
    /** textLayer 的父節點：卡與文字層的共同祖先，透明度鏈在這裡停 */
    private _stop: Node | null = null;
    private _recs: TextRecord[] = [];
    /** 卡上的停用遮罩（DisabledMask）；沒有或不在卡內就是 null */
    private _mask: Node | null = null;

    get attached(): boolean {
        return this._card !== null;
    }

    /** 把卡子樹裡的文字搬到 textLayer；已 attach 過會先 detach */
    attach(card: Node, textLayer: Node, mask: Node | null = null): void {
        if (this._card) this.detach();
        this._card = card;
        this._stop = textLayer.parent;
        const cw = card.worldPosition;
        const cs = card.worldScale;

        // 遮罩只在卡內才有效；文字排在遮罩之前（繪製順序較早）才會被蓋住
        const order = preorder(card);
        const maskIdx = mask ? order.indexOf(mask) : -1;
        this._mask = maskIdx >= 0 ? mask : null;
        // 先把所有相對量算好，再搬移（搬移後世界座標就不準了）
        const recs: TextRecord[] = [];
        for (const node of collectLabelNodes(card)) {
            // 在 updateAlignment 之前記下原本的本地值（Widget 對齊會改 position）
            const pos = new Vec3(node.position.x, node.position.y, node.position.z);
            const scale = new Vec3(node.scale.x, node.scale.y, node.scale.z);
            const widget = node.getComponent(Widget);
            let widgetWasEnabled = false;
            if (widget) {
                widget.updateAlignment();
                widgetWasEnabled = widget.enabled;
                widget.enabled = false;
            }
            const hadUI = node.getComponent(UIOpacity) !== null;
            const uo = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
            const wp = node.worldPosition;
            const ws = node.worldScale;
            recs.push({
                node,
                parent: node.parent!,
                siblingIndex: node.getSiblingIndex(),
                active: node.active,
                pos,
                scale,
                rel: new Vec3((wp.x - cw.x) / nz(cs.x), (wp.y - cw.y) / nz(cs.y), (wp.z - cw.z) / nz(cs.z)),
                relScale: new Vec3(ws.x / nz(cs.x), ws.y / nz(cs.y), ws.z / nz(cs.z)),
                ownAlpha: chainOpacity(node, card),
                hadUI,
                origOpacity: uo.opacity,
                widget,
                widgetWasEnabled,
                underMask: maskIdx >= 0 && order.indexOf(node) < maskIdx,
            });
        }
        this._recs = recs;
        for (const r of recs) {
            r.node.setParent(textLayer);
        }
        this.sync();
    }

    /** 依卡目前的 worldPosition／worldScale 把文字擺回去；卡已銷毀則銷毀文字 */
    sync(): void {
        const card = this._card;
        if (!card) return;
        if (!card.isValid) {
            for (const r of this._recs) if (r.node.isValid) r.node.destroy();
            this._recs = [];
            this._card = null;
            this._stop = null;
            this._mask = null;
            return;
        }
        const cw = card.worldPosition;
        const cs = card.worldScale;
        const cardAlpha = chainOpacity(card, this._stop);
        const cardActive = card.activeInHierarchy;
        const mask = this._mask;
        const maskFactor = mask && mask.isValid && mask.activeInHierarchy ? 1 - this._maskAlpha(mask) : 1;
        for (const r of this._recs) {
            const node = r.node;
            if (!node.isValid) continue;
            node.setWorldPosition(new Vec3(cw.x + r.rel.x * cs.x, cw.y + r.rel.y * cs.y, cw.z + r.rel.z * cs.z));
            node.worldScale = new Vec3(r.relScale.x * cs.x, r.relScale.y * cs.y, r.relScale.z * cs.z);
            node.active = r.active && cardActive;
            const uo = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
            uo.opacity = Math.round(255 * cardAlpha * r.ownAlpha * (r.underMask ? maskFactor : 1));
        }
    }

    /** 遮罩的有效不透明度（Sprite 顏色 alpha × 遮罩所在的透明度鏈） */
    private _maskAlpha(mask: Node): number {
        const color = mask.getComponent(Sprite)?.color;
        const a = color ? color.a / 255 : 1;
        return Math.min(1, Math.max(0, a * chainOpacity(mask, this._stop)));
    }

    /** 搬回原父節點與順序，恢復 Widget、UIOpacity 與 active */
    detach(): void {
        const card = this._card;
        for (const r of this._recs) {
            const node = r.node;
            if (!node.isValid) continue;
            node.setParent(r.parent);
            node.setSiblingIndex(r.siblingIndex);
            // 搬移期間 sync 寫的是相對文字層的本地值，這裡還原成原本相對父節點的位置與縮放
            node.position = new Vec3(r.pos.x, r.pos.y, r.pos.z);
            node.scale = new Vec3(r.scale.x, r.scale.y, r.scale.z);
            node.active = r.active;
            if (r.widget && r.widget.isValid) r.widget.enabled = r.widgetWasEnabled;
            // 沒有 UIOpacity 的文字：加的那個留著，透明度設回 255（視覺上等同沒有）
            const uo = node.getComponent(UIOpacity);
            if (uo) uo.opacity = r.hadUI ? r.origOpacity : 255;
        }
        // 卡已銷毀（sync 沒來得及處理）時，文字照樣銷毀，不殘留
        if (card && !card.isValid) {
            for (const r of this._recs) if (r.node.isValid) r.node.destroy();
        }
        this._recs = [];
        this._card = null;
        this._stop = null;
        this._mask = null;
    }
}
