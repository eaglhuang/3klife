/**
 * 城況、官員任命、城市經驗的畫面介面（只有型別）。
 * 畫面由大地圖組實作，只讀這裡的 View、只呼叫 CityScreenApi；數值與公式之後再定。
 * 字串欄位一律是顯示用繁中（已過 i18n）；id 欄位給程式判斷。
 */
import type { IntelReport, IntelTier } from './IntelService';

/** 規模：殘破小鎮、小城、中城、大城、都城 */
export type CityScale = 'ruined' | 'small' | 'middle' | 'large' | 'capital';

/** 大城類型。commerce、industry 是使用者指定；其餘四類是提案 */
export type CityLargeType = 'commerce' | 'industry' | 'farm' | 'fishery' | 'culture' | 'garrison';

/** 城市十項數值 */
export type CityItemId = 'security' | 'commerce' | 'construction' | 'education' | 'population'
    | 'soil' | 'tool' | 'fishing' | 'catering' | 'herding';

/** 生活圈裡誰做的活動；locals 是沒有玩家的城由當地人累積 */
export type CityActorKind = 'general' | 'citizen' | 'merchant' | 'locals';

export interface CityItemValue {
    readonly id: CityItemId;
    readonly label: string;
    /** 0..100 */
    readonly value: number;
}

/** 城況頁 */
export interface CityStatusView {
    readonly cityId: string;
    readonly cityName: string;
    readonly owned: boolean;
    /** full：玩家的城或打探過的城（數值精確、年收入與任官數照給）；rough：其他城沒打探過（數值取 25 的倍數、年收入 0、任官數 0） */
    readonly detail: 'full' | 'rough';
    readonly scale: { readonly id: CityScale; readonly label: string };
    /** 只有大城、都城有值 */
    readonly largeType: { readonly id: CityLargeType; readonly label: string } | null;
    readonly items: readonly CityItemValue[];
    /** 一年（四季）收入；不含圍城 */
    readonly yearly: { readonly gold: number; readonly grain: number };
    readonly officers: { readonly filled: number; readonly open: number };
}

/** 一個官職的位子 */
export interface OfficerPostView {
    readonly postId: string;
    readonly postName: string;
    readonly branch: 'civil' | 'military';
    readonly income: 'gold' | 'grain';
    readonly items: readonly CityItemId[];
    readonly abilities: readonly string[];
    /** null＝當地官吏代管 */
    readonly holder: { readonly generalId: string; readonly name: string; readonly fitPercent: number } | null;
    /** 遊戲設定職位（非史實） */
    readonly gameSetting: boolean;
}

export interface OfficerPostsView {
    readonly cityId: string;
    readonly posts: readonly OfficerPostView[];
    /** 玩家的城（換頁順序） */
    readonly cityOrder: readonly string[];
    readonly yearly: { readonly gold: number; readonly grain: number };
    readonly yearlyAllClerks: { readonly gold: number; readonly grain: number };
    /** 任命存檔欄位未核准：畫面要顯示「重開後不保留」 */
    readonly persisted: boolean;
}

export interface OfficerCandidateView {
    readonly generalId: string;
    readonly name: string;
    readonly fitPercent: number;
    /** 非 null 時不可選，內容是原因（出征中、受傷、關押、已任他城…） */
    readonly blockedReason: string | null;
    readonly current: boolean;
    /** 改派此人後的該城年收入 */
    readonly yearlyIfAppointed: { readonly gold: number; readonly grain: number };
}

/** 城市經驗來源（上一季） */
export interface CityExpSource {
    readonly actor: CityActorKind;
    readonly activityId: string;
    readonly label: string;
    readonly times: number;
    readonly exp: number;
    /** 玩家親自做的 */
    readonly byPlayer: boolean;
    /** 本季這一項已到上限 */
    readonly capped: boolean;
}

/** 升級條件。經驗的 id 固定是 'exp'，專長條件用數值 id */
export interface CityUpgradeItem {
    readonly id: 'exp' | CityItemId;
    readonly label: string;
    readonly need: number;
    readonly have: number;
    readonly met: boolean;
}

export interface CityUpgradeGain {
    /** 'officers' | 'yield' | 'populationCap' | 'specialty' | 'unlock' */
    readonly id: string;
    readonly label: string;
    readonly from: string;
    readonly to: string;
}

export interface CityExpView {
    readonly cityId: string;
    readonly cityName: string;
    readonly currentTier: { readonly id: CityScale; readonly name: string };
    /** 已是都城時 null */
    readonly nextTier: { readonly id: CityScale; readonly name: string } | null;
    readonly exp: { readonly have: number; readonly need: number };
    readonly lastSeason: readonly CityExpSource[];
    readonly items: readonly CityUpgradeItem[];
    readonly gains: readonly CityUpgradeGain[];
    /** 中城升大城時列出全部大城類型（由玩家選）；每項 conditions 附現值與目標，全部達標才 selectable；不是大城升級步驟時為空 */
    readonly largeTypeOptions: readonly {
        readonly id: CityLargeType;
        readonly label: string;
        readonly selectable: boolean;
        readonly conditions: readonly { readonly item: 'exp' | CityItemId; readonly label: string; readonly have: number; readonly need: number; readonly met: boolean }[];
    }[];
    readonly canUpgrade: boolean;
}

export type CityUpgradeResult =
    | { readonly ok: true; readonly scale: CityScale; readonly largeType: CityLargeType | null }
    | { readonly ok: false; readonly reason: string };

/** 畫面唯一的入口（由 GameSession.cityScreen 提供）。cityId 不存在時 View 回 null */
export interface CityScreenApi {
    cityStatusView(cityId: string): CityStatusView | null;
    officerPostsView(cityId: string): OfficerPostsView | null;
    officerCandidates(cityId: string, postId: string): readonly OfficerCandidateView[];
    /** generalId 為 null 表示拿下 */
    /** move 為 false 且此人已任他職：回 { ok:false, reason:'busy', city, post }；move 為 true 時從舊職拿下再任 */
    setOfficerAppointment(cityId: string, postId: string, generalId: string | null, move?: boolean): { readonly ok: true } | { readonly ok: false; readonly reason: string; readonly city?: string; readonly post?: string };
    /** 回傳任職者換了幾格 */
    autoAppointOfficersRealm(): number;
    cityExpView(cityId: string): CityExpView | null;
    /** 玩家按下才升；不自動、不降級 */
    applyCityUpgrade(cityId: string, largeType?: CityLargeType): CityUpgradeResult;
    /** 打探前的理由（沒有就是 null，不扣錢不記）；UI 先問，通過才扣檔位價再呼叫 scoutCity */
    scoutRefusal(cityId: string, level?: number): string | null;
    /** 打探實際要付的銀兩（唯一價格路徑：畫面顯示與扣款都用它）：max(最低檔價, 檔位價 − 同季同國已持有的情報檔價)；不能打探回 reasonKey（同 scoutRefusal） */
    cityScoutPrice(cityId: string, level?: number): CityScoutPriceResult;
    /** 打探他家的城（不能打探自己的城）；不扣錢（扣款在 UI port）。記次數，並記下城主勢力的同檔情報（intelBought）；檔位 1～3 ＝ 25／60／120 銀。text 是畫面組的情報文字（沒給用預設）。reasonKey：city.scout.off／unknown／own／limit／level／no_silver */
    scoutCity(cityId: string, level?: number, text?: CityScoutText): CityScoutResult;
}

/** 打探價結果：ok 時 amount 為實際扣款額；否則 reasonKey 與 scoutRefusal 相同 */
export type CityScoutPriceResult = { readonly ok: true; readonly amount: number } | { readonly ok: false; readonly reasonKey: string };

/** 打探結果（暫定規則見 city-exp.provisional.json 的 scout 與 intel-purchase.json 的檔位） */
export type CityScoutResult = { readonly ok: true; readonly count: number; readonly level: number } | { readonly ok: false; readonly reasonKey: string };

/** 情報文字：同一份 IntelMemo 的 own／lines（語系由畫面決定，核心只記 report） */
export type CityScoutText = (report: IntelReport, tier: IntelTier) => { readonly own: readonly string[]; readonly lines: readonly string[] };
