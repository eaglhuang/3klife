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
import { findUcufNode } from './UcufNodeLookup';

export type SpriteFrameLoader = (path: string, done: (frame: SpriteFrame | null) => void) => void;

export const loadSpriteFrameFromResources: SpriteFrameLoader = (path, done) => {
    resources.load(`${path}/spriteFrame`, SpriteFrame, (err, frame) => done(err ? null : frame));
};

let hallBackground: HallBackgroundHolder<SpriteFrame> | null = null;

/** 大廳底圖（全螢幕大圖）：跨大廳重載共用一個持有者，記憶體裡只留當下那張。 */
export const loadHallBackground: SpriteFrameLoader = (path, done) => {
    hallBackground ??= new HallBackgroundHolder(new BigImageCache<SpriteFrame>(new SpriteFrameBigImageLoader(), { maxEntries: 1 }));
    hallBackground.show(path, done);
};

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
            if (frame) (node.getComponent(Sprite) ?? node.addComponent(Sprite)).spriteFrame = frame;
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
