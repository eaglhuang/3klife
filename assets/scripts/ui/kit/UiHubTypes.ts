// @spec-source → docs/ui-ux/ui-scene-hub-interface.md (doc_other_4294) v0.2
/** UiHubTypes — 可下滑據點的接口（純型別）。新增功能＝段清單多一筆。 */
import type { Node, SpriteFrame } from 'cc';
import type { UiButtonId, UiHandle, UiIconId, UiText } from './UiKitTypes';

/** 0～1，以場景圖左上角為原點 */
export interface HubPoint { x: number; y: number }
export interface HubRect extends HubPoint { width: number; height: number }
/** 直拿與橫拿各給一份，因為圖的裁切不同 */
export interface HubByOrientation<T> { portrait: T; landscape: T }

export interface HubSceneArt {
    /** 場景圖代號，不是檔案路徑 */
    id: string;
    /** 寬 ÷ 高；圖還沒載到時先用它留位置 */
    aspect: number;
}

export type HubGate =
    | { kind: 'open' }
    /** 條件一定要寫；有進度就給 */
    | { kind: 'locked'; condition: UiText; progress?: { now: number; goal: number } };

export type HubBadge = { kind: 'dot' } | { kind: 'count'; value: number };

export interface HubEntrance {
    /** 同時是按鈕代號，引導紅框靠它找位置 */
    id: UiButtonId;
    title: UiText;
    icon?: UiIconId;
    /** 可按範圍 */
    hit: HubByOrientation<HubRect>;
    /** 掛牌中心；不給＝放在可按範圍下緣 */
    sign?: HubByOrientation<HubPoint>;
    /** 掛牌第二行，例如「2 件完成」 */
    status?: { text: UiText; tone: 'normal' | 'ready' | 'busy' };
    badge?: HubBadge;
    /** 掛牌下緣的進度格，例如本季第 2／4 週 */
    pips?: { now: number; total: number };
    /** 只擺著看、按了沒反應（敬請期待） */
    inert?: boolean;
    /** 不給＝open */
    gate?: HubGate;
}

export interface HubPerson {
    id: string;
    generalId: string;
    /** 腳底位置 */
    at: HubByOrientation<HubPoint>;
    /** 站立高度占場景圖高的比例 */
    height: number;
    facing?: 'left' | 'right';
    bubble?: UiText;
}

/** 段內道具圖（籤筒之類）；腳底位置與高度跟小人一樣用段內比例 */
export interface HubProp {
    id: string;
    /** resources 下的圖檔路徑（不含副檔名以外的後綴） */
    path: string;
    at: HubByOrientation<HubPoint>;
    height: number;
}

export interface HubSection {
    /** 全遊戲穩定代號 */
    id: string;
    title: UiText;
    art: HubByOrientation<HubSceneArt>;
    /** 一段一功能；同功能有多個入口才放多個，第一個是主入口 */
    entrances: HubEntrance[];
    people?: HubPerson[];
    props?: HubProp[];
    /** 整段鎖住；入口自己的鎖仍各自有效 */
    gate?: HubGate;
}

export interface HubView {
    /** 同代號更新資料時留在原位置 */
    key: string;
    title: UiText;
    sections: HubSection[];
    /** 只在第一次打開時用；之後由玩家自己捲 */
    openAt?: string;
    /** 底列高度，css px；沒有底列給 0 */
    bottomBar: number;
    /** 直拿才用：第一段前面的留白、最後一段後面的地面，css px */
    edge?: { lead: number; tail: number };
    /** 跳到某段時段的上緣離安全區再留的距離（頂列與暗幕蓋住的範圍），css px；直拿才用，沒有給 0 */
    topClear?: number;
}

export type HubEvent =
    | { type: 'enter'; section: string; entrance: UiButtonId }
    | { type: 'locked'; section: string; entrance: UiButtonId; condition: UiText }
    | { type: 'person'; section: string; person: string }
    /** 停在哪一段，畫面可存起來下次用 */
    | { type: 'sectionChange'; section: string }
    | { type: 'back' };

export interface HubHandle extends UiHandle<HubView> {
    /** 引導或跳轉用；到位才結束，找不到回傳 false */
    scrollTo(target: { section: string } | { entrance: UiButtonId }): Promise<boolean>;
    /** 功能頁蓋在上面時暫停氣泡輪播 */
    setPaused(paused: boolean): void;
}

/** 等大地圖組的資源管理器；元件只認這兩個動作 */
export interface HubArtPort {
    /** 載不到回傳 null，不丟錯 */
    acquire(artId: string, owner: string): Promise<SpriteFrame | null>;
    release(artId: string, owner: string): void;
}

export interface HubPorts {
    art: HubArtPort;
    /** 把武將畫進 host（大小已設好）；由畫面接共用讀取器 GeneralArtView。host 銷毀時要自己歸還圖 */
    showPerson(host: Node, generalId: string): void;
}
