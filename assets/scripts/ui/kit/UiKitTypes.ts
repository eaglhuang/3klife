// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/**
 * UiKitTypes — 共用 UI 元件的統一接口（純型別，不依賴 cc）。
 * 輸入是資料、輸出是事件；要什麼樣子由材質範圍決定，各組不傳顏色、貼圖、圓角。
 */
import type { MissionIcon } from '../mission/MissionIconModel';

/** literal 只給玩家取的名字這類不翻譯的字 */
export type UiText = { key: string; zhTW: string; args?: string[] } | { literal: string };
export type UiIconId = MissionIcon;

/** 轉向與換語系由元件自己重排 */
export interface UiHandle<V> {
    /** 整份換掉，不做局部修改 */
    update(view: V): void;
    /** 可重複呼叫；之後不再發事件 */
    destroy(): void;
}

/** 全遊戲穩定代號「畫面.鈕名」，例如 lobby.sortie；引導紅框靠它找鈕 */
export type UiButtonId = `${string}.${string}`;
export type UiButtonRole = 'primary' | 'secondary' | 'tertiary';
export type UiBlockedReason = 'disabled' | 'locked' | 'unaffordable';
export type UiButtonState =
    | { kind: 'normal' }
    | { kind: 'disabled'; reason?: UiText }
    /** 鎖定一定要說怎麼解鎖 */
    | { kind: 'locked'; reason: UiText }
    /** 等待中，擋連點 */
    | { kind: 'busy' };

export interface UiPrice {
    icon?: UiIconId;
    /** 沒有圖示的貨幣顯示名稱 */
    name: UiText;
    amount: number;
    affordable: boolean;
}

export interface UiButtonView {
    id: UiButtonId;
    role: UiButtonRole;
    text?: UiText;
    icon?: UiIconId;
    /** 不給＝normal */
    state?: UiButtonState;
    badge?: { kind: 'dot' } | { kind: 'count'; value: number };
    price?: UiPrice;
    selected?: boolean;
    longPress?: boolean;
    /** 只有圖示時必填 */
    a11yText?: UiText;
}

export type UiButtonEvent =
    | { type: 'press'; id: UiButtonId }
    | { type: 'longPress'; id: UiButtonId }
    /** 按到不能按的鈕；畫面要提示原因 */
    | { type: 'blocked'; id: UiButtonId; why: UiBlockedReason; reason?: UiText };

export type UiPopupSize = 'small' | 'medium' | 'full';
export interface UiPopupView {
    /** 同鍵只開一個 */
    key: string;
    size: UiPopupSize;
    title: UiText;
    /** 最多 3 顆，primary 最多 1 顆 */
    buttons?: UiButtonView[];
    close: { corner: boolean; mask: boolean };
    /** 標題字級（css px）；沒給用內文＋2 */
    titleCss?: number;
    /** 左下返回；full 預設有 */
    back?: boolean;
    /** 有值才出現問號 */
    help?: UiText;
    /** Narrowest button in a row, css px; for longer button words */
    minButtonCss?: number;
}
export type UiPopupEvent =
    | { type: 'close'; by: 'corner' | 'mask' | 'back' }
    /** 轉向後內容區大小變了，內容請重排 */
    | { type: 'relayout'; width: number; height: number }
    | { type: 'help'; text: UiText }
    | UiButtonEvent;

export interface UiConfirmView {
    key: string;
    title: UiText;
    body: UiText;
    confirm: UiText;
    /** 不給＝只有一顆確認 */
    cancel?: UiText;
    /** danger：確認鈕深棗紅，醒目的預設鈕是取消 */
    tone?: 'normal' | 'danger';
}
/** dismissed＝畫面被關掉，玩家沒有選 */
export type UiConfirmResult = 'confirm' | 'cancel' | 'dismissed';

export interface UiToastView {
    /** 可用 hideUiToast(key) 提早收 */
    key?: string;
    text: UiText;
    tone?: 'info' | 'success' | 'warning';
    level?: 'normal' | 'important';
    /** 不給＝由提示條決定 */
    seconds?: number;
    /** 被橫幅壓下仍補播 */
    keepIfCovered?: boolean;
}

export interface UiEmptyView {
    icon?: UiIconId;
    text: UiText;
    /** 必須說怎麼取得（標準 19） */
    howTo: UiText;
    /** 真的沒有去處才省略 */
    go?: UiButtonView;
}

export type UiLoadingState =
    /** progress 0～1；不給＝轉圈 */
    | { kind: 'loading'; text: UiText; progress?: number }
    | { kind: 'failed'; reason: UiText; retry: UiButtonView };
export interface UiLoadingView {
    scope: 'inline' | 'screen';
    state: UiLoadingState;
    /** 多久後才出現，預設 1000（標準 20）；失敗立刻出現 */
    delayMs?: number;
}

export interface UiRewardPort<Notice> {
    /** 收完才結束；有彈窗或確認框時排在最後 */
    show(notice: Notice): Promise<void>;
    readonly busy: boolean;
}
