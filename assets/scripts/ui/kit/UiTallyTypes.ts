// @spec-source → docs/ui-ux/ui-tally-card-interface.md (doc_other_4293) v0.2
/** UiTallyTypes — 共用虎符卡的接口（純型別）。資料由畫面算好傳入，元件不算相剋、不篩選、不排序。 */
import type { ResourceScope } from '../../core/systems/ResourceScope';
import type { TallyVerdict } from '../../core/systems/TallyMatchup';
import type { UiButtonEvent, UiEmptyView, UiText } from './UiKitTypes';

/** slot＝窄版直式，四張排一列 */
export type TallyCardSize = 'hand' | 'cell' | 'large' | 'slot';
export type TallyRarity = 'R' | 'SR' | 'SSR' | 'UR';

export type TallyOwnership =
    | { kind: 'owned'; count: number }
    /** 沒有就要說怎麼取得 */
    | { kind: 'unowned'; howTo: UiText };

export type TallyCardState =
    | { kind: 'normal' }
    | { kind: 'locked'; reason: UiText }
    /** 有這張卡但現在不能用：兵不夠、糧不夠、名額滿。short 是卡上短字 */
    | { kind: 'unavailable'; short: UiText; reason: UiText };

/** 直接收 TallyMatchup.judgeTallies 的判定；even 不分優劣，傳進來也不顯示 */
export interface TallyMatchup {
    kind: TallyVerdict;
    /** 一行原因，例如「剋制敵方騎兵」 */
    reason: UiText;
}

export interface TallyCardView {
    /** 列表內唯一；同名卡可有多張 */
    id: string;
    name: UiText;
    /** 沿用戰場的兵種代號，圖示與單字由元件查 */
    troopType: string;
    rarity: TallyRarity;
    /** 1～5，超過該稀有度上限會截掉 */
    stars: number;
    ownership: TallyOwnership;
    /** 沿用 TallyCardData.artResource；不給或載不到就用暫代卡圖 */
    artId?: string;
    /** 不給＝normal */
    state?: TallyCardState;
    selected?: boolean;
    matchup?: TallyMatchup;
    /** 出戰中 */
    deployed?: boolean;
    /** 灌注等級：5 銀章、8 金章 */
    infuseLevel?: number;
    ownerName?: UiText;
    cost?: { troops?: number; food?: number };
    badge?: { kind: 'dot' } | { kind: 'count'; value: number };
}

export type TallyBlockedReason = 'locked' | 'unowned' | 'unavailable';
export type TallyCardEvent =
    | { type: 'press'; id: string }
    | { type: 'longPress'; id: string }
    /** 只有 draggable 時發；座標是 UI 座標，拖曳本體由畫面自己做 */
    | { type: 'dragStart'; id: string; x: number; y: number }
    | { type: 'blocked'; id: string; why: TallyBlockedReason; reason: UiText };

export interface TallyCardOptions {
    size: TallyCardSize;
    draggable?: boolean;
    /** 列表共用的圖範圍（由列表持有、列表銷毀時 dispose）；不給就每次重畫自己開、自己還 */
    scope?: ResourceScope;
}

export interface TallyFilterOption { id: string; text: UiText; count: number }
export interface TallyFilterGroup { id: string; options: TallyFilterOption[]; selected: string }

export interface TallyCardListView {
    /** 換了代號才回到頂端；同代號更新資料會留在原位置 */
    key: string;
    size: 'cell' | 'large' | 'slot';
    /** 已經篩好、排好的結果 */
    cards: TallyCardView[];
    /** 要出現哪些籤由畫面決定；元件照單全收 */
    filters?: TallyFilterGroup[];
    /** 籤很少時填在右邊的一行說明，例如「依這一關挑選」；籤太多放不下就不顯示 */
    filterNote?: UiText;
    empty: UiEmptyView;
}
export type TallyCardListEvent =
    | TallyCardEvent
    | { type: 'filter'; group: string; option: string }
    | UiButtonEvent;
