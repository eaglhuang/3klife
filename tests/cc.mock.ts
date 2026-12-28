/**
 * cc.mock.ts — Cocos Creator 引擎 API 的最小 Mock
 */

export class Vec3 {
    static readonly ZERO: Vec3 = new Vec3(0, 0, 0);
    constructor(public x = 0, public y = 0, public z = 0) {}
    static scaleAndAdd(out: Vec3, a: Vec3, b: Vec3, scale: number): Vec3 {
        out.x = a.x + b.x * scale; out.y = a.y + b.y * scale; out.z = a.z + b.z * scale;
        return out;
    }
    clone(): Vec3 {
        return new Vec3(this.x, this.y, this.z);
    }
    multiplyScalar(k: number): this { this.x *= k; this.y *= k; this.z *= k; return this; }
    add(o: Vec3): this { this.x += o.x; this.y += o.y; this.z += o.z; return this; }
    lerp(to: Vec3, t: number): this { this.x += (to.x - this.x) * t; this.y += (to.y - this.y) * t; this.z += (to.z - this.z) * t; return this; }
}
export class Color {
    constructor(public r = 255, public g = 255, public b = 255, public a = 255) {}
    declare static WHITE: Color;
    multiply(other: Color): this { this.r = Math.round(this.r * other.r / 255); this.g = Math.round(this.g * other.g / 255); this.b = Math.round(this.b * other.b / 255); this.a = Math.round(this.a * other.a / 255); return this; }
    set(color: Color): this;
    set(r: number, g: number, b: number, a?: number): this;
    set(r: number | Color, g = 0, b = 0, a = 255): this {
        if (typeof r === 'number') { this.r = r; this.g = g; this.b = b; this.a = a; } else { this.r = r.r; this.g = r.g; this.b = r.b; this.a = r.a; }
        return this;
    }
    clone(): Color { return new Color(this.r, this.g, this.b, this.a); }
    static fromHEX<T extends Color>(out: T, hex: string): T { return out.fromHEX(hex); }
    /** 與引擎相同：#RRGGBB 或 #RRGGBBAA */
    fromHEX(hex: string): this {
        const h = hex.replace("#", "");
        const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
        return this.set(n(0), n(2), n(4), h.length >= 8 ? n(6) : 255);
    }
}

// ─── 基礎 UI 類型 (必須在 Node 之前) ──────────────────────────────────────────

export class UITransform {
    width = 0; height = 0; anchorX = 0.5; anchorY = 0.5;
    declare anchorPoint: { x: number; y: number };
    setContentSize(w: number, h: number): void { this.width = w; this.height = h; }
    getContentSize() { return { width: this.width, height: this.height }; }
    get contentSize() { return { width: this.width, height: this.height }; }
    setAnchorPoint(x: number, y: number): void { this.anchorX = x; this.anchorY = y; }
    convertToNodeSpaceAR(_worldPoint: any, _out?: any): any { return _out ?? new Vec3(); }
    convertToWorldSpaceAR(_nodePoint: any, _out?: any): any { return _out ?? new Vec3(); }
    getBoundingBoxToWorld(): any { return { x: 0, y: 0, width: this.width, height: this.height }; }
}

export class Label {
    static readonly HorizontalAlign = { LEFT: 0, CENTER: 1, RIGHT: 2 };
    static readonly VerticalAlign   = { TOP: 0, CENTER: 1, BOTTOM: 2 };
    static readonly Overflow        = { NONE: 0, CLAMP: 1, SHRINK: 2, RESIZE_HEIGHT: 3 };
    useSystemFont = false;
    enabled = true;
    updateRenderData(_force?: boolean): void { /* mock */ }
    static readonly CacheMode       = { NONE: 0, BITMAP: 1, CHAR: 2 };
    isValid = true; string = ''; fontSize = 20; color = new Color(); horizontalAlign = 0; verticalAlign = 0; overflow = 0;
    isBold = false; font: any = null; lineHeight = 0; enableWrapText = false;
    declare node: Node;
    declare spacingX: number;
    declare cacheMode: number;
    declare outlineColor: Color;
    declare enableOutline: boolean;
    declare outlineWidth: number;
    declare enableShadow: boolean;
    declare shadowColor: Color;
    declare shadowOffset: any;
    declare shadowBlur: number;
    declare isItalic: boolean;
    getComponent<T = any>(_type: (new (...args: any[]) => T) | string): T | null { return null; }
}

export class Layout {
    static readonly Type = { NONE: 0, HORIZONTAL: 1, VERTICAL: 2, GRID: 3 };
    static readonly ResizeMode = { NONE: 0, CONTAINER: 1, CHILDREN: 2 };
    static readonly VerticalDirection = { TOP_TO_BOTTOM: 0, BOTTOM_TO_TOP: 1 };
    declare static Constraint: any;
    declare static HorizontalDirection: any;
    declare static AxisDirection: any;
    type = 0; resizeMode = 0; spacingY = 0; paddingTop = 0; verticalDirection = 0; isValid = true;
    declare constraint: number;
    declare constraintNum: number;
    declare cellSize: any;
    declare spacingX: number;
    declare paddingLeft: number;
    declare paddingRight: number;
    declare paddingBottom: number;
    declare startAxis: number;
    declare horizontalDirection: number;
    declare enabled: boolean;
    updateLayout(_force?: boolean): void { /* mock */ }
}

export class Button {
    static readonly EventType = { CLICK: 'click' };
    static readonly Transition = { NONE: 0, COLOR: 1, SPRITE: 2, SCALE: 3 };
    transition = 0; interactable = true; enabled = true; zoomScale = 1;
    declare target: any;
    declare normalSprite: any;
    declare pressedSprite: any;
    declare hoverSprite: any;
    declare disabledSprite: any;
    node: any = null;
}
export class Toggle extends Button {
    isChecked = false;
}
export class Sprite {
    enabled = true; isValid = true; spriteFrame: any = null;
    declare node: Node;
    declare color: Color;
    declare sizeMode: number;
    declare type: number;
    declare trim: boolean;
    declare grayscale: boolean;
    declare customMaterial: any;
    declare fillRange: number;
    declare static SizeMode: any;
    declare static Type: any;
}
export class UIRenderer {
    enabled = true; isValid = true;
    declare node: Node;
}
export class UIOpacity { opacity = 255; isValid = true; }
export class Event { type = ''; }
/** 全螢幕攔截點擊（奧義 cut-in 疊層，PROG-2-2250） */
export class BlockInputEvents { }
export class Prefab { decRef(): void { /* mock */ } }

// ─── Node ───────────────────────────────────────────────────────────────────

export class ProgressBar {
    [key: string]: any;
}

export class Node {
    angle = 0;
    getWorldScale(): Vec3 { return new Vec3(1, 1, 1); }
    declare worldPosition: Vec3;
    declare worldScale: Vec3;
    isChildOf(_parent: any): boolean { return false; }
    /** 測試用：場景根（mock 不建場景，恆為 null） */
    declare scene: any;
    inverseTransformPoint(out: any, _p: any): any { return out ?? new Vec3(); }
    static readonly EventType = { NODE_DESTROYED: 'node-destroyed', SIZE_CHANGED: 'size-changed', CHILD_ADDED: 'child-added', ACTIVE_IN_HIERARCHY_CHANGED: 'active-in-hierarchy-changed', TOUCH_START: 'touch-start', TOUCH_MOVE: 'touch-move', TOUCH_CANCEL: 'touch-cancel', TOUCH_END: 'touch-end', MOUSE_UP: 'mouse-up', MOUSE_WHEEL: 'mouse-wheel' };
    public children: Node[] = [];
    get components(): any[] { return this._components; }
    destroyAllChildren(): void { /* mock */ }
    targetOff(_target?: unknown): void { /* mock */ }
    removeFromParent(): void { /* mock */ }
    setParent(value: Node | null, _keepWorldTransform?: boolean): void { this.parent = value; }
    private _parent: Node | null = null;
    public layer = 1;
    private _handlers = new Map<string, Array<(arg?: any) => void>>();
    private _components: any[] = [];

    constructor(public name: string = "") {}
    declare position: Vec3;
    declare scale: Vec3;
    declare activeInHierarchy: boolean;
    getChildByPath(path: string): Node | null {
        let cur: Node | null = this;
        for (const seg of path.split('/').filter(Boolean)) {
            cur = cur?.children.find(c => c.name === seg) ?? null;
            if (!cur) return null;
        }
        return cur;
    }
    emit(event: string, arg?: any): void { this.__emit(event, arg); }
    dispatchEvent(event: { type: string }): void { this.__emit(event.type, event); }
    off(event: string, handler?: (arg?: any) => void, _target?: any): void {
        if (!handler) { this._handlers.delete(event); return; }
        const list = this._handlers.get(event);
        if (list) this._handlers.set(event, list.filter(h => h !== handler));
    }

    get parent(): Node | null { return this._parent; }
    set parent(v: Node | null) {
        if (this._parent) {
            const idx = this._parent.children.indexOf(this);
            if (idx !== -1) this._parent.children.splice(idx, 1);
        }
        this._parent = v;
        if (v && v.children.indexOf(this) === -1) v.children.push(this);
    }

    addComponent<T = any>(type: (new (...args: any[]) => T) | string): T {
        const comp = new (type as new (...args: any[]) => T)() as any;
        comp.node = this;
        this._components.push(comp);
        return comp;
    }

    getComponent<T = any>(type: (new (...args: any[]) => T) | string): T | null {
        if (!type || typeof type !== 'function') return null;
        return this._components.find(c => c instanceof type) || null;
    }

    getComponents<T = any>(type: (new (...args: any[]) => T) | string): T[] {
        if (!type || typeof type !== 'function') return [];
        return this._components.filter(c => c instanceof type) as T[];
    }

    addChild(node: Node): void { node.parent = this; }
    insertChild(node: Node, _index: number): void { node.parent = this; }
    getChildByName(name: string): Node | null { return this.children.find(c => c.name === name) || null; }
    
    removeAllChildren(): void {
        const kids = this.children.slice();
        kids.forEach(c => c.parent = null);
        this.children = [];
    }

    hasEventListener(_type: string): boolean { return false; }
    on(event: string, handler: (arg?: any) => void, _target?: any, _useCapture?: any): void {
        const list = this._handlers.get(event) ?? [];
        list.push(handler);
        this._handlers.set(event, list);
    }

    once(event: string, handler: () => void, _target?: any): void { this.on(event, handler); }

    setPosition(_x: any, _y?: number, _z?: number): void {}
    setWorldPosition(_pos: any, _y?: number, _z?: number): void {}
    setRotationFromEuler(_x: number, _y: number, _z: number): void {}
    setScale(_v: any, _y?: number, _z?: number): void {}
    get active(): boolean { return true; }
    set active(_v: boolean) {}
    get isValid(): boolean { return true; }

    destroy(): boolean { this.parent = null; return true; }
    getSiblingIndex(): number { return this._parent ? this._parent.children.indexOf(this) : 0; }
    setSiblingIndex(_index: number): void { /* mock */ }
    walk(cb: (node: Node) => void): void { cb(this); this.children.forEach(c => c.walk(cb)); }
    getComponentInChildren<T = any>(type: (new (...args: any[]) => T) | string): T | null {
        const own = this.getComponent(type);
        if (own) return own;
        for (const c of this.children) {
            const found = c.getComponentInChildren(type);
            if (found) return found;
        }
        return null;
    }
    getComponentsInChildren<T = any>(type: (new (...args: any[]) => T) | string): T[] {
        const out: T[] = [];
        this.walk(n => { const c = n.getComponent(type); if (c) out.push(c); });
        return out;
    }

    __emit(event: string, arg?: any): void {
        const list = this._handlers.get(event) ?? [];
        list.forEach(h => h(arg));
    }
}

export class Component {
    public node = new Node();
    public isValid = true;
    scheduleOnce(fn: () => void, _delay: number): void { fn(); }
    protected onDestroy(): void { /* mock：生命週期空實作，供子類 override */ }
    schedule(_fn: (...args: any[]) => void, _interval?: number): void { /* mock */ }
    unschedule(_fn: (...args: any[]) => void): void { /* mock */ }
    declare enabled: boolean;
    getComponent<T = any>(type: (new (...args: any[]) => T) | string): T | null { return this.node.getComponent(type); }
    addComponent<T = any>(type: (new (...args: any[]) => T) | string): T { return this.node.addComponent(type); }
}

export function instantiate(noP: any): Node {
    if (noP instanceof Node) return new Node(noP.name + " (Clone)");
    return new Node("New Instance");
}

export class Tween<T = any> {
    [key: string]: any;
    static stopAllByTarget(_target: any): void { /* mock */ }
}
export function tween(_target: any) {
    return {
        to: (_duration?: number, _props?: Record<string, unknown>, _opts?: Record<string, unknown>) => tween(_target),
        by: (_duration?: number, _props?: Record<string, unknown>, _opts?: Record<string, unknown>) => tween(_target),
        delay: (_duration?: number) => tween(_target),
        union: () => tween(_target),
        repeatForever: (_t?: unknown) => tween(_target),
        call: (_fn?: () => void) => tween(_target),
        start: (): any => {},
    };
}

// ─── 系統 ───────────────────────────────────────────────────────────────────

export const Layers = { Enum: { DEFAULT: 1, UI_2D: 1 << 25 } };
export const geometry = { Ray: class { o = new Vec3(); d = new Vec3(); } };
export const gfx = {
    CullMode: { NONE: 0 },
    BlendFactor: { ZERO: 0, ONE: 1, SRC_ALPHA: 2, ONE_MINUS_SRC_ALPHA: 3, SRC_COLOR: 4, ONE_MINUS_SRC_COLOR: 5 },
    BufferTextureCopy: class { texOffset = { x: 0, y: 0, z: 0 }; texExtent = { width: 0, height: 0, depth: 1 }; },
};
// 裝飾器同時支援 @x 與 @x(...) 兩種寫法，型別放寬為 any（mock 僅供型別檢查）
export const _decorator: {
    ccclass: any;
    property: any;
    requireComponent: any;
    executeInEditMode: any;
} = {
    ccclass: (_name?: string) => (_: any) => {},
    property: () => (_: any, __: any) => {},
    requireComponent: () => (_: any, __: any) => {},
    executeInEditMode: () => (_: any) => {},
};

/** 引擎的類別登錄表；測試環境沒有登錄任何元件，一律回傳 null，呼叫端要能處理取不到的情況。 */
/** 引擎的存活檢查：測試裡沒有銷毀流程，物件存在就視為有效 */
export function isValid(value: unknown, _strict?: boolean): boolean { return value !== null && value !== undefined; }

export const js = {
    getClassByName(_name: string): unknown { return null; },
};

/** 遊戲主迴圈替身（totalTime：毫秒；PremiumSheen 的全域時鐘用） */
export const game = { totalTime: 0, frameTime: 16 };

/** 螢幕替身（OutingPanel 讀 devicePixelRatio） */
export const screen = { devicePixelRatio: 1, windowSize: { width: 412, height: 892 } };

export const macro = { CLEANUP_IMAGE_CACHE: false };
export const dynamicAtlasManager = { enabled: true, maxAtlasCount: 5 };
export const sys = {
    isBrowser: false,
    isMobile: false,
    NetworkType: { NONE: 0, LAN: 1, WWAN: 2 },
    isNative: false,
    getNetworkType(): number { return 1; },
    getSafeAreaRect(): { x: number; y: number; width: number; height: number } { return { x: 0, y: 0, width: 1920, height: 1080 }; },
    localStorage: {
        _data: new Map<string, string>(),
        getItem(key: string): string | null { return this._data.get(key) ?? null; },
        setItem(key: string, val: string): void { this._data.set(key, val); },
        removeItem(key: string): void { this._data.delete(key); },
        clear(): void { this._data.clear(); }
    }
};

// 補齊 Animation 等
export class Animation { play(_clip?: string): void {} stop(): void {} }
export class Camera {
    declare node: any;
    worldToScreen(_out: any, _worldPos?: any): any { return _out; }
    screenToWorld(_out: any, _screenPos?: any, _w?: number, _h?: number): any { return _out; }
    convertToUINode(_worldPos: any, _uiNode: any, _out?: any): any { return _out; }
}
export class Canvas {
    node: any = null;
}

export class Graphics {
    enabled = true; isValid = true;
    declare node: Node;
    declare fillColor: Color;
    declare strokeColor: Color;
    declare lineWidth: number;
    declare lineCap: number;
    declare lineJoin: number;
    static LineCap = { BUTT: 0, ROUND: 1, SQUARE: 2 };
    static LineJoin = { BEVEL: 0, ROUND: 1, MITER: 2 };
    getMaterialInstance(_index: number): { overridePipelineStates(_s: Record<string, unknown>): void } | null { return null; }
    arc(_cx: number, _cy: number, _r: number, _a0: number, _a1: number, _ccw?: boolean): void { /* mock */ }
    quadraticCurveTo(_cx: number, _cy: number, _x: number, _y: number): void { /* mock */ }
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, _x: number, _y: number): void { /* mock */ }
    clear(): void { /* mock */ }
    fill(): void { /* mock */ }
    stroke(): void { /* mock */ }
    roundRect(_x: number, _y: number, _w: number, _h: number, _r: number): void { /* mock */ }
    moveTo(_x: number, _y: number): void { /* mock */ }
    lineTo(_x: number, _y: number): void { /* mock */ }
    close(): void { /* mock */ }
    rect(_x: number, _y: number, _w: number, _h: number): void { /* mock */ }
    circle(_x: number, _y: number, _r: number): void { /* mock */ }
    ellipse(_x: number, _y: number, _rx: number, _ry: number): void { /* mock */ }
}
export class ParticleSystem {
    startColor: any; play(): void {}
    /* 以下欄位只做型別佔位，mock 不模擬粒子行為 */
    [key: string]: any;
}
export class Burst { time = 0; repeatCount = 1; repeatInterval = 0; count: any = 0; }
export class AudioSource {
    loop = false;
    volume = 1;
    playing = false;
    clip: AudioClip | null = null;
    play(): void {}
    pause(): void {}
    stop(): void {}
    playOneShot(_clip: AudioClip, _volumeScale?: number): void {}
}
export class AudioClip { name: string = ""; }
export class CurveRange { constant = 0; }
export class Vec4 { constructor(public x = 0, public y = 0, public z = 0, public w = 0) {} set(x: number, y: number, z: number, w: number): this { this.x = x; this.y = y; this.z = z; this.w = w; return this; } }
export class Rect { constructor(public x = 0, public y = 0, public width = 0, public height = 0) {} }
export class Widget {
    [key: string]: any;
    declare static AlignMode: any;
}
export class Font { [key: string]: any; }
export class JsonAsset { [key: string]: any; }
export class Asset { [key: string]: any; }
export class ImageAsset { [key: string]: any; constructor(_nativeAsset?: any) {} }
export class Texture2D {
    [key: string]: any;
    declare static PixelFormat: any;
    declare static Filter: any;
    declare static WrapMode: any;
}
export class SpriteFrame { declare addRef: () => any; declare decRef: (autoRelease?: boolean) => any; [key: string]: any; }
/** 文字描邊（組件替身） */
export class LabelOutline { declare node: Node; color = new Color(); width = 1; enabled = true; }
/** 輸入框（組件替身，只供型別與事件名稱） */
export class EditBox {
    static readonly EventType = { EDITING_DID_BEGAN: 'editing-did-began', EDITING_DID_ENDED: 'editing-did-ended', TEXT_CHANGED: 'text-changed', EDITING_RETURN: 'editing-return' };
    declare node: Node;
    string = '';
    [key: string]: any;
}
export class Material { [key: string]: any; }
export class EffectAsset { [key: string]: any; }
export class SpriteAtlas { [key: string]: any; }
export class MeshRenderer { [key: string]: any; }
export class NodePool { [key: string]: any; }
export class AssetManager { [key: string]: any; }
/* 命名空間型別：AssetManager.Bundle 供 load 回呼標註用 */
export declare namespace AssetManager {
    interface Bundle {
        load(path: string, type: any, onComplete: (err: any, asset: any) => void): void;
        load(path: string, onComplete: (err: any, asset: any) => void): void;
        [key: string]: any;
    }
}
/* 單例或命名空間的佔位，mock 不提供實作（runtime 仍為 undefined，與舊行為一致） */
export declare const director: { getScene(): Node | null; [key: string]: any };
export declare const Director: any;
export declare const Game: any;
export declare const resources: {
    load(paths: string[], type: any, onComplete: (err: any, assets: any[]) => void): void;
    getDirWithPath(path: string, type?: any): { path: string }[];
    load(path: string, type: any, onComplete: (err: any, asset: any) => void): void;
    load(path: string, onComplete: (err: any, asset: any) => void): void;
    loadDir(path: string, type: any, onComplete: (err: any, assets: any[]) => void): void;
    loadDir(path: string, onComplete: (err: any, assets: any[]) => void): void;
    [key: string]: any;
};
export declare const assetManager: {
    getBundle(name: string): AssetManager.Bundle | null;
    loadBundle(name: string, onComplete: (err: any, bundle: AssetManager.Bundle) => void): void;
    loadRemote(url: string, onComplete: (err: any, asset: any) => void): void;
    loadRemote(url: string, options: any, onComplete: (err: any, asset: any) => void): void;
    [key: string]: any;
};
export declare const utils: any;
export declare const primitives: any;
export declare const v3: any;
export class GradientRange { color = new Color(); }

export class Size { constructor(public width = 0, public height = 0) {} }
export class Vec2 { constructor(public x = 0, public y = 0) {} }
export class Mask {
    [key: string]: any;
    static Type: Record<string, number> = { GRAPHICS_RECT: 0, GRAPHICS_ELLIPSE: 1, GRAPHICS_STENCIL: 2, SPRITE_STENCIL: 3 };
}
export class ScrollView { [key: string]: any; }
export class ScrollBar {
    [key: string]: any;
    static Direction: Record<string, number> = { HORIZONTAL: 0, VERTICAL: 1 };
}

// ─── 輸入事件（BattleUIBridge 全域點擊／鍵盤監聽用）────────────────────────────
export class EventTouch {
    propagationStopped = false;
    getID(): number | null { return 0; }
    getUIStartLocation(): Vec2 { return new Vec2(0, 0); }
    getLocation(): { x: number; y: number } {
        return { x: 0, y: 0 };
    }
    /** 畫布（設計解析度）座標；測試替身固定回傳原點 */
    getUILocation(): Vec2 {
        return new Vec2(0, 0);
    }
    getUIDelta(): Vec2 { return new Vec2(0, 0); }
}
export class EventMouse {
    getUILocation(): Vec2 { return new Vec2(0, 0); }
    getScrollY(): number { return 0; }
    getLocation(): { x: number; y: number } {
        return { x: 0, y: 0 };
    }
}
export class EventKeyboard {
    keyCode = 0;
}
export enum HorizontalTextAlignment { LEFT = 0, CENTER = 1, RIGHT = 2 }
export enum VerticalTextAlignment { TOP = 0, CENTER = 1, BOTTOM = 2 }
export enum KeyCode {
    ESCAPE = 27,
}
export const Input = {
    EventType: { TOUCH_START: 'touch-start', TOUCH_END: 'touch-end', MOUSE_DOWN: 'mouse-down', MOUSE_UP: 'mouse-up', MOUSE_MOVE: 'mouse-move', TOUCH_MOVE: 'touch-move', KEY_UP: 'key-up', KEY_DOWN: 'key-down' },
} as const;
export const input = {
    on(_type: string, _callback: (...args: any[]) => void, _target?: unknown): void {},
    off(_type: string, _callback?: (...args: any[]) => void, _target?: unknown): void {},
};

// 縮放策略（PROG-2-1626）：數值與 Cocos 3.x ResolutionPolicy 常數一致
export const ResolutionPolicy = { EXACT_FIT: 0, NO_BORDER: 1, SHOW_ALL: 2, FIXED_HEIGHT: 3, FIXED_WIDTH: 4 } as const;

export const view = {
    getFrameSize: () => ({ width: 1920, height: 1080 }),
    getDesignResolutionSize: () => ({ width: 1920, height: 1080 }),
    setDesignResolutionSize: (_w: number, _h: number, _policy?: number): void => undefined,
    getVisibleSize: () => ({ width: 1920, height: 1080 }),
    getScaleX: (): number => 1,
    getScaleY: (): number => 1,
    getViewportRect: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    setResolutionPolicy: (_policy: number): void => undefined,
    on: (_event: string, _cb: () => void, _target?: any): void => undefined,
    off: (_event: string, _cb: () => void, _target?: any): void => undefined,
};

/** Spine 組件最小型別替身（只供 SpineGeneralOverlay 型別檢查；測試以執行期 stub 替換實作）。 */
export namespace sp {
    export class SkeletonData {
        [key: string]: any;
        addRef(): void { /* mock */ }
        decRef(): void { /* mock */ }
        getRuntimeData(): { findAnimation(name: string): unknown; findSkin(name: string): unknown } { return { findAnimation: () => null, findSkin: () => null }; }
    }
    export class Skeleton {
        premultipliedAlpha = true; skeletonData: SkeletonData | null = null; customMaterial: Material | null = null;
        color: Color = new Color(); timeScale = 1;
        setAnimation(_track: number, _name: string, _loop: boolean): { trackTime: number; delay: number } | null { return null; }
        addAnimation(_track: number, _name: string, _loop: boolean, _delay: number): unknown { return null; }
        getCurrent(_track: number): { animation?: unknown; loop: boolean; trackTime: number; animationEnd: number } | null { return null; }
        setSkin(_name: string): void { /* mock */ }
        clearTracks(): void { /* mock */ }
        setToSetupPose(): void { /* mock */ }
    }
}

/** 測試替身：真引擎有此單例，測試裡沒有動畫系統 */
export const TweenSystem: any = { instance: null };
