/**
 * WalkSheetView.ts — 走路格圖的 Cocos 播放端（薄包裝；算格與循環在 ../WalkSheetModel）
 *
 * 接線：const cfg = findWalkSheet(json, id); const tex = cfg && await loadWalkSheetTexture(cfg);
 *       const view = tex && cfg ? new WalkSheetView(parent, tex, cfg, bodyH) : null; 每幀 view.tick(dt)。
 * 退回順序：有格圖 → WalkSheetView；沒有（無設定或載入失敗）→ 原本靜態圖上下晃。
 * 預乘 alpha（premultiply）不改 Cocos 預設，沿用引擎設定。
 */
import { Node, Rect, resources, Size, Sprite, SpriteFrame, Texture2D, UITransform, Vec2 } from 'cc';
import {
    resolveWalkClip, walkFrameIndex, walkFrameRect, walkSheetLayout,
    type WalkClip, type WalkClipName, type WalkSheetConfig,
} from '../WalkSheetModel';

// ─────────────────────────────────────────────────────────────────────────────
//  貼圖載入（同圖共用一個 promise；失敗不快取）
// ─────────────────────────────────────────────────────────────────────────────

interface TexEntry {
    tex: Texture2D | null;
    promise: Promise<Texture2D | null>;
    resolve: (t: Texture2D | null) => void;
}

const texCache = new Map<string, TexEntry>();

/** 載入走路格圖；失敗回 null 並 console.warn，不丟例外 */
export function loadWalkSheetTexture(cfg: WalkSheetConfig): Promise<Texture2D | null> {
    const hit = texCache.get(cfg.image);
    if (hit) return hit.promise;
    let resolveFn: (t: Texture2D | null) => void = () => undefined;
    const entry: TexEntry = {
        tex: null,
        promise: new Promise<Texture2D | null>((r) => { resolveFn = r; }),
        resolve: () => undefined,
    };
    entry.resolve = resolveFn;
    // 先登記再 load：resources.load 若同步回呼，也找得到自己
    texCache.set(cfg.image, entry);
    resources.load(cfg.image, Texture2D, (err, tex) => {
        // 已被 releaseWalkSheetTextures 釋放（或換成新的一筆）：不保留引用
        if (texCache.get(cfg.image) !== entry) { entry.resolve(null); return; }
        if (err || !tex) {
            console.warn(`[WalkSheet] 載入失敗：${cfg.image}`, err);
            texCache.delete(cfg.image); // 失敗不快取，下次可重試
            entry.resolve(null);
            return;
        }
        tex.addRef();
        entry.tex = tex;
        entry.resolve(tex);
    });
    return entry.promise;
}

/**
 * 離開場景時釋放：已載好的貼圖 decRef，清空快取；還在載入中的先回 null，載完回呼時也不會再保留。
 * 仍在使用中的 WalkSheetView 須先 destroy。
 */
export function releaseWalkSheetTextures(): void {
    for (const e of texCache.values()) {
        if (e.tex) e.tex.decRef();
        else e.resolve(null);
    }
    texCache.clear();
}

// ─────────────────────────────────────────────────────────────────────────────
//  SpriteFrame 共用（同一張貼圖＋同一組格設定 → 同一個陣列，參考計數）
// ─────────────────────────────────────────────────────────────────────────────

interface SharedFrames {
    readonly key: string;
    readonly frames: SpriteFrame[];
    refs: number;
}

const frameSets = new Map<Texture2D, Map<string, SharedFrames>>();

function maxFrameIndex(cfg: WalkSheetConfig): number {
    let max = cfg.clips.walk ? cfg.clips.walk.start + cfg.clips.walk.count - 1 : 0;
    if (cfg.clips.idle) max = Math.max(max, cfg.clips.idle.start + cfg.clips.idle.count - 1);
    return max;
}

function acquireFrames(tex: Texture2D, cfg: WalkSheetConfig): SharedFrames {
    const max = maxFrameIndex(cfg);
    const key = `${cfg.cellW}|${cfg.cellH}|${cfg.cols}|${max}`;
    let byKey = frameSets.get(tex);
    if (!byKey) {
        byKey = new Map<string, SharedFrames>();
        frameSets.set(tex, byKey);
    }
    let s = byKey.get(key);
    if (!s) {
        const frames: SpriteFrame[] = [];
        for (let i = 0; i <= max; i++) {
            const r = walkFrameRect(cfg, i);
            const sf = new SpriteFrame();
            sf.texture = tex;
            sf.rect = new Rect(r.x, r.y, r.width, r.height);
            sf.originalSize = new Size(r.width, r.height);
            sf.offset = new Vec2(0, 0);
            frames.push(sf);
        }
        s = { key, frames, refs: 0 };
        byKey.set(key, s);
    }
    s.refs++;
    return s;
}

function releaseFrames(tex: Texture2D, s: SharedFrames): void {
    s.refs--;
    if (s.refs > 0) return;
    for (const sf of s.frames) sf.destroy();
    const byKey = frameSets.get(tex);
    if (byKey) {
        byKey.delete(s.key);
        if (byKey.size === 0) frameSets.delete(tex);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
//  播放端
// ─────────────────────────────────────────────────────────────────────────────

export class WalkSheetView {
    /** 根節點，原點＝腳底中心 */
    readonly node: Node;
    private readonly body: Node;
    private readonly bodyUi: UITransform;
    private readonly sprite: Sprite;
    private readonly cfg: WalkSheetConfig;
    private readonly tex: Texture2D;
    private readonly shared: SharedFrames;
    private motion: WalkClipName = 'idle';
    private clip: WalkClip;
    private time = 0;
    private phase = 0;
    private index = -1;
    private bodyH: number;
    private destroyed = false;

    constructor(parent: Node, texture: Texture2D, cfg: WalkSheetConfig, displayBodyH: number) {
        this.cfg = cfg;
        this.tex = texture;
        this.bodyH = displayBodyH;
        this.shared = acquireFrames(texture, cfg);
        this.clip = resolveWalkClip(cfg, this.motion);

        this.node = new Node('WalkSheet');
        this.node.layer = parent.layer;
        parent.addChild(this.node);
        this.body = new Node('Body');
        this.body.layer = parent.layer;
        this.node.addChild(this.body);
        this.bodyUi = this.body.addComponent(UITransform);
        this.sprite = this.body.addComponent(Sprite);
        this.sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        this._layout();
        this._refresh();
    }

    /** 換動作；同一動作不重設時間，換了才從頭開始 */
    setMotion(name: WalkClipName): void {
        if (this.destroyed || name === this.motion) return;
        this.motion = name;
        this.clip = resolveWalkClip(this.cfg, name);
        this.time = 0;
        this._refresh();
    }

    /** 朝向：1＝向右（圖的原向）、-1＝向左；用子節點翻，不動根節點的縮放 */
    setFacing(dir: 1 | -1): void {
        if (this.destroyed) return;
        this.body.setScale(dir < 0 ? -1 : 1, 1, 1);
    }

    /** 顯示身高（像素）；寬高依整格等比縮放 */
    setBodyHeight(px: number): void {
        if (this.destroyed || !(px > 0) || px === this.bodyH) return;
        this.bodyH = px;
        this._layout();
    }

    /** 動作循環中的相位（0～1），讓多人不同步 */
    setPhase(p: number): void {
        if (this.destroyed) return;
        this.phase = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
        this._refresh();
    }

    /** 每幀呼叫；只有換格時才設 spriteFrame */
    tick(dt: number): void {
        if (this.destroyed) return;
        if (Number.isFinite(dt) && dt > 0) this.time += dt;
        this._refresh();
    }

    /**
     * 銷毀自己的節點與（無人再用時）共用的 SpriteFrame；不釋放共用貼圖。
     * 先 removeFromParent：cc 的 destroy 到幀尾才移除，同 parent 馬上建新的不會撞到舊節點。可重複呼叫。
     */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.sprite.spriteFrame = null;
        this.node.removeFromParent();
        this.node.destroy();
        releaseFrames(this.tex, this.shared);
    }

    private _layout(): void {
        const L = walkSheetLayout(this.cfg, this.bodyH);
        this.bodyUi.setContentSize(L.width, L.height);
        this.bodyUi.setAnchorPoint(L.anchorX, L.anchorY);
        this.body.setPosition(0, 0, 0);
    }

    private _refresh(): void {
        const cycle = this.clip.count / this.clip.fps;
        const idx = walkFrameIndex(this.clip, this.time + this.phase * cycle);
        if (idx === this.index) return;
        this.index = idx;
        const f = this.shared.frames[idx];
        if (f) this.sprite.spriteFrame = f;
    }
}
