# 城況／官員任命／城市經驗：畫面介面定義（2026-12-28，C 線）

給大地圖組接畫面用。**只有型別，還沒有實作**；數字與公式之後再定。型別檔：`assets/scripts/core/systems/CityContract.ts`（補丁 `docs/patches/city-contract-r26.patch`，可直接套 v66-r26）。

## 畫面要知道的
- 只讀 View、只呼叫 `CityScreenApi`；全部在 `?cityTribute=1` 後。
- 「去哪裡提升」：依 `CityUpgradeItem.id`（`exp` 或十項數值）與 `CityExpSource.activityId` 對應畫面。活動清單見下。
- 條件 id 用 `construction`（建設）、`security`（治安）、`population`（人口）等數值 id；升級沒有花費條件。
- 升級：小→中只看經驗；中→大：經驗＋一項專長；大→都：經驗＋專長更高＋另一項。
- 開局玩家第一座城是「殘破小鎮」。

## 大城類型怎麼定（兩案，型別都支援）
| 案 | 好處 | 壞處 |
|---|---|---|
| 依最高數值自動定 | 玩家不用多學一步 | 不好規劃；要在升級當下定死，否則會跳來跳去 |
| 升級時玩家選（建議） | 玩家決定城的走向 | 多一個選單；要擋數值沒達標的類型 |

## 待定
- 「殘破小鎮」可開幾個官職（小城 4、中 7、大 10、都 16）。
- 經驗數值、遞減與每季上限。
- 任命存檔欄位未核准，`persisted` 為 false 時畫面顯示「重開後不保留」。

## 活動 id 與「去哪裡提升」（數值暫定；**記分尚未接進遊戲**）
| activityId | 誰 | 名稱 | 經驗（一般／玩家） | 每季上限 | 去哪裡 |
|---|---|---|---|---|---|
| `dom_farming` | 武將 | 內政・農耕 | 4／8 | 24 | 武將內政 |
| `dom_commerce` | 武將 | 內政・商業 | 4／8 | 24 | 武將內政 |
| `dom_diplomacy` | 武將 | 內政・外交 | 3／6 | 18 | 武將內政 |
| `dom_arms` | 武將 | 內政・軍備 | 3／6 | 18 | 武將內政 |
| `dom_scouting` | 武將 | 內政・偵查 | 2／4 | 12 | 武將內政 |
| `outing_general` | 武將 | 武將出巡 | 3／6 | 18 | 出巡 |
| `season_product` | 武將 | 武將季末成品 | 2／4 | 12 | 武將（季末成品） |
| `outing_morale` | 市民 | 出巡民心 | 3／6 | 12 | 出巡 |
| `pop_growth` | 市民 | 季末人口成長 | 2／2 | 8 | 季末結算（自動） |
| `market_sale` | 商人 | 市集售出 | 3／6 | 18 | 市集 |
| `caravan_trade` | 商人 | 商隊互市 | 4／8 | 16 | 世界互市 |
| `life_market` | 商人 | 生活圈市場買賣 | 1／2 | 6 | 生活圈市場 |
| `locals_tax` | 當地人 | 當地季末上繳 | 2／2 | 8 | 自動 |
| `locals_pop` | 當地人 | 當地人口成長 | 2／2 | 8 | 自動 |
| `locals_admin` | 當地人 | 當地官吏代管 | 2／2 | 8 | 自動 |

十項數值條件（commerce、tool…）目前沒有對應的提升操作：成長公式（`CityItemGrowth.ts`）尚未接進遊戲，畫面可先寫「隨官員任命逐季成長（尚未開放）」。

## 型別
```ts
/**
 * 城況、官員任命、城市經驗的畫面介面（只有型別）。
 * 畫面由大地圖組實作，只讀這裡的 View、只呼叫 CityScreenApi；數值與公式之後再定。
 * 字串欄位一律是顯示用繁中（已過 i18n）；id 欄位給程式判斷。
 */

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
    /** 中城升大城且由玩家選類型時非空；由數值決定時為空 */
    readonly largeTypeOptions: readonly { readonly id: CityLargeType; readonly label: string; readonly met: boolean }[];
    readonly canUpgrade: boolean;
}

export type CityUpgradeResult =
    | { readonly ok: true; readonly scale: CityScale; readonly largeType: CityLargeType | null }
    | { readonly ok: false; readonly reason: string };

/** 畫面唯一的入口（之後由 GameSession 提供）。cityId 不存在時 View 回 null */
export interface CityScreenApi {
    cityStatusView(cityId: string): CityStatusView | null;
    officerPostsView(cityId: string): OfficerPostsView | null;
    officerCandidates(cityId: string, postId: string): readonly OfficerCandidateView[];
    /** generalId 為 null 表示拿下 */
    setOfficerAppointment(cityId: string, postId: string, generalId: string | null): { readonly ok: true } | { readonly ok: false; readonly reason: string };
    /** 回傳任職者換了幾格 */
    autoAppointOfficersRealm(): number;
    cityExpView(cityId: string): CityExpView | null;
    /** 玩家按下才升；不自動、不降級 */
    applyCityUpgrade(cityId: string, largeType?: CityLargeType): CityUpgradeResult;
}
```
