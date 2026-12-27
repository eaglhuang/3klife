// @spec-source → UI-2-0148（UI-2-0123 子項）：幕府大廳主題套用的 Cocos 節點實作
/**
 * LobbyHallThemeNodeView — LobbyHallThemeView 的 Cocos 實作。
 *
 * 在大廳根節點底下以 _ucufId 找節點（UcufNodeLookup），切換 active、換 SpriteFrame、套色。
 * 找不到的節點直接略過（例如節慶槽平時不在 layout 裡），不拋錯。
 * SpriteFrame 載入函式可注入，預設走 resources.load；同一節點連續換圖時只採用最後一次的結果。
 * Unity 對照：像一個持有 Transform 根節點的 ThemeBinder，用 tag 找 Image 後換 sprite 與 color。
 */
import { GradientBackground } from '../components/GradientBackground';
import { setSpriteFillColor } from '../components/SolidBackground';
import { Color, Node, resources, Sprite, SpriteFrame, UIOpacity } from 'cc';
import type { HallTint } from '../../core/systems/HallTheme';
import { LOBBY_HALL_THEME_NODE_IDS, type LobbyHallThemeView } from './LobbyHallThemeApplier';
import { BigImageCache } from '../../core/bigimage/BigImageCache';
import { SpriteFrameBigImageLoader } from '../../core/bigimage/BigImageLoaderCc';
import { HallBackgroundHolder } from './HallBackgroundHolder';
import { registerExternalPool } from '../../core/systems/ResourceHubFinal';
import { findUcufNode } from './UcufNodeLookup';

export type SpriteFrameLoader = (path: string, done: (frame: SpriteFrame | null) => void) => void;

export const loadSpriteFrameFromResources: SpriteFrameLoader = (path, done) => {
    resources.load(`${path}/spriteFrame`, SpriteFrame, (err, frame) => done(err ? null : frame));
};

/** 大廳底圖（全螢幕大圖）：殿內與主背景共用同一個引用計數快取，離開大廳全放。 */
const backgroundCache = new BigImageCache<SpriteFrame>(new SpriteFrameBigImageLoader(), { maxEntries: 1 });
registerExternalPool({
    name: 'lobby-background', category: 'texture',
    bytes: () => backgroundCache.stats().bytes,
    trim: () => backgroundCache.purgeUnreferenced(),
});
const holders = new Set<HallBackgroundHolder<SpriteFrame>>();
/** 正掛著底圖的節點 → 版面原本的圖：放圖前換回去（大廳去戰場時節點會停放，不能留著已釋放的圖） */
const backgroundNodes = new Map<Node, SpriteFrame | null>();

export function createBackgroundHolder(): HallBackgroundHolder<SpriteFrame> {
    const holder = new HallBackgroundHolder(backgroundCache);
    holders.add(holder);
    return holder;
}

let hallBackground: HallBackgroundHolder<SpriteFrame> | null = null;

export const loadHallBackground: SpriteFrameLoader = (path, done) => {
    hallBackground ??= createBackgroundHolder();
    hallBackground.show(path, done);
};

/** 底圖都載好（或超過 timeoutMs，不卡住進大廳）時完成 */
export function whenLobbyBackgroundsReady(timeoutMs = 3000): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); });
    const all = Promise.all(Array.from(holders, (holder) => holder.ready())).then(() => undefined);
    return Promise.race([all, limit]).then(() => clearTimeout(timer));
}

/** 離開大廳：摘掉節點上的底圖、歸還全部借用、卸載 */
export function releaseLobbyBackgrounds(): void {
    backgroundNodes.forEach((original, node) => {
        const sprite = node.isValid ? node.getComponent(Sprite) : null;
        if (sprite) sprite.spriteFrame = original?.isValid === false ? null : original;
    });
    backgroundNodes.clear();
    holders.forEach((holder) => holder.clear());
    holders.clear();
    hallBackground = null;
    backgroundCache.purge(''); // 還在載的也一併：載完就放
}

/** '#RRGGBB' → [r, g, b]；格式不對回傳 null。 */
export function parseHexRgb(hex: string): [number, number, number] | null {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const v = parseInt(m[1], 16);
    return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
}

export class LobbyHallThemeNodeView implements LobbyHallThemeView {
    private readonly _pendingSprite = new Map<string, string>();
    /** 版面預設貼的是春景底圖：主題要的那張載好前先藏起來，不閃一格別的窗景 */
    private _backgroundShown = false;

    constructor(
        private readonly _root: Node,
        private readonly _loadSprite: SpriteFrameLoader = loadSpriteFrameFromResources,
        private readonly _loadBackground: SpriteFrameLoader = _loadSprite === loadSpriteFrameFromResources ? loadHallBackground : _loadSprite,
    ) {}

    setActive(nodeId: string, active: boolean): void {
        const node = findUcufNode(this._root, nodeId);
        if (node) node.active = active;
    }

    setSprite(nodeId: string, path: string): void {
        const node = findUcufNode(this._root, nodeId);
        if (!node) return;
        this._pendingSprite.set(nodeId, path);
        const background = nodeId === LOBBY_HALL_THEME_NODE_IDS.background;
        if (background && !this._backgroundShown) this._setOpacity(node, 0);
        const load = background ? this._loadBackground : this._loadSprite;
        load(path, frame => {
            // 載入期間又換了別張圖，舊結果作廢
            if (this._pendingSprite.get(nodeId) !== path) return;
            this._pendingSprite.delete(nodeId);
            if (!node.isValid) return;
            if (frame) {
                const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
                if (background && !backgroundNodes.has(node)) backgroundNodes.set(node, sprite.spriteFrame);
                sprite.spriteFrame = frame;
            }
            // 載入失敗也要亮回版面預設圖，不能留一片黑
            if (background) { this._backgroundShown = true; this._setOpacity(node, 255); }
        });
    }

    private _setOpacity(node: Node, value: number): void {
        (node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity)).opacity = value;
    }

    setTint(nodeId: string, tint: Readonly<HallTint>): void {
        const node = findUcufNode(this._root, nodeId);
        const rgb = parseHexRgb(tint.color);
        if (!node || !rgb) return;
        // 夜色的顏色與透明度烘在漸層規格裡：漸層重畫會蓋掉 sprite.color，這裡再上色反而壓淡
        if (nodeId === LOBBY_HALL_THEME_NODE_IDS.nightTint && node.getComponent(GradientBackground)) return;
        const alpha = Math.round(Math.min(1, Math.max(0, tint.alpha)) * 255);
        const sprite = node.getComponent(Sprite);
        if (sprite) {
            setSpriteFillColor(sprite, new Color(rgb[0], rgb[1], rgb[2], alpha));
            return;
        }
        // 沒有 Sprite 的容器（皮膚由子節點繪製）只能調整整體透明度
        const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        opacity.opacity = alpha;
    }
}
