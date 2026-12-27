/**
 * ResourceScope — 全遊戲資源管理器的公開接口（已凍結 2026-12-25：之後只能加，不能改、不能刪）。
 *
 * 用法：每個場景／頁面／彈窗開一個範圍，借的東西都掛在範圍上，關閉時 dispose() 一次還清。
 *
 *   this._res = services().resource.scope('WorldMapPanel');
 *   const lease = await this._res.load<SpriteFrame>('ui/world/bg', 'sprite');
 *   if (!lease) return;                 // 範圍已關（圖已代還），什麼都不要做
 *   this.sprite.spriteFrame = lease.asset;
 *   ...
 *   onDestroy() { this._res.dispose(); }
 *
 * 武將圖仍走 ui/core/GeneralArt（介面不變）；要掛在範圍上用 scope.defer(() => GeneralArt.release(r))。
 * 硬規則（任何實作都要遵守）：只能釋放當初載入的那個資源。範圍記住載入回來的原始資產，只對它 decRef。
 * 呼叫端事後換上去的東西（spriteFrame.texture、引擎動態合圖的貼圖等）一律不可 decRef／destroy。
 *
 * 硬規則：同一資產的舊寫法使用者必須一起搬（搬之前先跑 node tools_node/find-resource-users.js <路徑>）。
 *
 * 不支援（需要時先問總PM，各組不得自己補）：縮圖先顯示、遠端載入（loadRemote／網址圖）。
 *
 * 本檔只有型別，不含實作；實作見 ResourceHubCore.ts（帳目）與 ResourceLegacyBackend.ts（過渡版底層）。
 */
import type { Node, Prefab } from 'cc';

/** 資源種類。asset 型別：sprite=SpriteFrame、texture=Texture2D、image=ImageAsset、atlas=SpriteAtlas、
 *  json=解析後的資料物件（不是 JsonAsset）、prefab=Prefab、font=Font、spine=sp.SkeletonData、
 *  audio=AudioClip、material=Material、effect=EffectAsset */
export type ResKind =
    | 'sprite' | 'texture' | 'image' | 'atlas' | 'json' | 'prefab'
    | 'font' | 'spine' | 'audio' | 'material' | 'effect';

export interface ResLoadOpts {
    /** 分包名（'vfx_core'、'audio'…）；不給就是 resources。未載入的分包會自動載入 */
    bundle?: string;
    /** 只對 sprite：png 是 texture 型（沒有 spriteFrame 子資源）時直接走貼圖 */
    preferTexture?: boolean;
}

/** 一次借用。asset 可能和別的範圍共用，不要改它的內容（例如 9-slice inset 要自己用 texture 包 SpriteFrame） */
export interface DirItem<T = unknown> {
    /** 資產名（不含副檔名） */
    readonly name: string;
    /** 型別和單檔 load 完全相同（json 就是資料本身） */
    readonly asset: T;
}

export interface Lease<T = unknown> {
    readonly asset: T;
    readonly path: string;
    /** 提早歸還；重複呼叫無效。歸還前要先把畫面上的引用拿掉（sprite.spriteFrame = null） */
    release(): void;
}

/** 有引用計數的東西（cc.Asset 都是） */
export interface RefCountedLike {
    addRef(): unknown;
    decRef(autoRelease?: boolean): unknown;
}

/** 物件池來源：Prefab、模板節點、或自己建節點的函式（函式請一併給 opts.key） */
export type SpawnSource = Prefab | Node | (() => Node);

export interface PoolOpts {
    /** 池的名字；不給就以來源物件區分 */
    key?: string;
    /** 取出後掛到哪個父節點 */
    parent?: Node | null;
    /** 這個池最多留幾個閒置節點，超過就銷毀；預設 8 */
    max?: number;
}

export interface ResourceScope {
    /** 唯一識別，例如 'Lobby#1' 或 'Lobby#1/popup#2' */
    readonly id: string;
    readonly name: string;
    readonly disposed: boolean;
    /**
     * 借一個資源。同一路徑同時間只載一次，跨範圍共用，最後一個歸還才放。
     * 回 null＝載完前範圍已關（已代為歸還）。載入失敗 reject。
     */
    load<T = unknown>(path: string, kind: ResKind, opts?: ResLoadOpts): Promise<Lease<T> | null>;
    /** 整個目錄一起借（序列幀、分包音效、語系分檔）；一個 Lease 代表整包，每筆 { name, asset } */
    loadDir<T = unknown>(dir: string, kind: ResKind, opts?: ResLoadOpts): Promise<Lease<DirItem<T>[]> | null>;
    /** 打包裡有沒有這個資源（不載入）；分包尚未載入時回 false */
    has(path: string, kind: ResKind, opts?: ResLoadOpts): boolean;
    /** 接管別處拿到的資產（addRef，歸還時 decRef）。範圍已關時讓它可被釋放並回 null */
    hold<T extends RefCountedLike>(asset: T, label?: string): Lease<T> | null;
    /** 登記自訂清理（BigImage handle、GeneralArt 結果、自建貼圖…）。回傳的函式可提早執行；只會執行一次。範圍已關時立刻執行 */
    defer(cleanup: () => void): () => void;
    /** 從物件池取節點（特效、Prefab、模板）。範圍已關回 null */
    spawn(source: SpawnSource, opts?: PoolOpts): Node | null;
    /** 還節點回池；重複歸還無效。不是本範圍 spawn 的節點會直接銷毀並警告 */
    recycle(node: Node): void;
    /** 子範圍（彈窗、分頁、要整批換掉的一組圖）；父範圍 dispose 會一起帶走 */
    child(name: string): ResourceScope;
    /** 關閉：子範圍、池節點（含使用中的，一律銷毀）、defer、借用依序清掉。可重複呼叫，之後不能再用 */
    dispose(): void;
}

export interface BorrowFilter {
    /** 範圍 id 或名稱；含其子範圍 */
    scope?: string;
    path?: string;
}

export interface BorrowInfo {
    scope: string;
    path: string;
    kind: ResKind | 'held';
    bundle: string;
    count: number;
    /** count 之中還在載入的筆數 */
    loading: number;
    /** 最早一筆借用時間（ms） */
    since: number;
}

export interface ResourceHubStats {
    scopes: number;
    /** 目前帳上的資源數（去重） */
    assets: number;
    /** 借用筆數（含常駐） */
    borrows: number;
    loading: number;
    pinned: number;
    liveNodes: number;
    idleNodes: number;
}

export interface ResourceHub {
    scope(name: string): ResourceScope;
    /** 常駐（不隨任何範圍釋放）；重複呼叫只借一次。失敗回 false */
    pin(path: string, kind: ResKind, opts?: ResLoadOpts): Promise<boolean>;
    unpin(path: string, kind: ResKind, opts?: ResLoadOpts): void;
    /** 誰還借著什麼；常駐的 scope 是 'pinned' */
    borrows(filter?: BorrowFilter): BorrowInfo[];
    stats(): ResourceHubStats;
}

// ─── 實作端接口（畫面程式不需要看） ──────────────────────────────────────────

export interface AssetRequest {
    path: string;
    kind: ResKind;
    bundle?: string;
    preferTexture?: boolean;
    dir: boolean;
}

export interface LoadedAsset {
    asset: unknown;
    /**
     * 把這份資源還給引擎；帳目歸零時呼叫一次。
     * 只能動「load 當下拿到的那個物件」（要在 load 時就記住），不可事後從 asset 的欄位（texture 等）找東西來放。
     */
    dispose(): void;
}

/** 帳目層底下的載入器；過渡版與正式版、以及測試替身都實作它 */
export interface ResourceBackend {
    load(req: AssetRequest): Promise<LoadedAsset>;
    has(req: AssetRequest): boolean;
    instantiate(source: Prefab | Node): Node;
}

export type ResourceHubFactory = (backend: ResourceBackend) => ResourceHub;
