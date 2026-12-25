<!-- doc_id: doc_other_4293 -->
# 共用虎符卡接口草稿（v0.1）

- 狀態：**草稿，等 UIUX專家審**，審過才寫程式。任務卡 PROG-2-12785。
- 日期：2026-12-25。盤點基底：`17a9900f8a`。
- 依據：使用者裁定「全遊戲兵種卡都用戰場的標準虎符卡畫法」。共通規則沿用 [ui-kit-interface.md](ui-kit-interface.md)：輸入是資料、輸出是事件，文字傳翻譯鍵。

## 1. 現況盤點

戰場卡面本體是 `TigerTallyComposite`（戰場組持有，只讀）。資料與規則已拆成純邏輯檔，可直接沿用：`TallyCardStyle`（品階、星級、收藏狀態）、`TallyFrameTier`（七階外框）、`TallyCardFace`（卡圖路徑）、`TroopTypeBadge`（兵種章）。

| 位置 | 現在怎麼畫 | 換法 |
|---|---|---|
| 戰場手牌 `TigerTallyComposite` | 標準卡面 | 戰場組決定何時換，本組不動 |
| 戰場手機手牌 `TallyPhoneFace` | 蓋住標準卡面，另畫名稱、兵、糧三列，沒有稀有度與外框 | 同上；建議對應 `hand` 尺寸 |
| 出征選卡 4 格 `SortieSetupController` | **只有卡名文字，沒有卡面** | `cell` |
| 虎符總覽 `TallyOverviewPortraitView` | 自畫方盒，品階只有文字，沒有外框與兵種章 | `cell` 加卡片列表 |
| 兵種圖鑑 `EliteTroopCodexComposite` | 自己一套版面與載圖，玩家看得到「正式圖／占位圖」字樣 | `large` 加卡片列表 |
| 虎符詳情 `TigerTallyDetailComposite`、`TallyDetailPortraitPage` | 各自一套，尚未逐行讀 | 頂部換 `large`，內文不動 |
| 兵種資訊 `UnitInfoComposite` | 尚未逐行讀 | 開工前確認 |

學府的支援卡、導師卡是人物卡，不在這次範圍。

**會影響外觀的缺口**：七階外框（白綠藍紫金紅彩）目前全部沒有正式圖，都是同一張暫代框染色。收藏感要靠這七張框，需排美術。

圖鑑另有舊的 `LR` 品質；現有規則是併入 UR，換卡面後圖鑑的 `LR` 計數欄跟著拿掉。

## 2. 型別

```ts
export type TallyCardSize = 'hand' | 'cell' | 'large';
export type TallyRarity = 'R' | 'SR' | 'SSR' | 'UR';

export type TallyOwnership =
    | { kind: 'owned'; count: number }
    /** 沒有就要說怎麼取得 */
    | { kind: 'unowned'; howTo: UiText };

export type TallyCardState =
    | { kind: 'normal' }
    | { kind: 'locked'; reason: UiText }
    /** 有這張卡但現在不能用：兵不夠、糧不夠、名額滿。short 是角上短字 */
    | { kind: 'unavailable'; short: UiText; reason: UiText };

export interface TallyMatchup {
    kind: 'recommended' | 'advantage' | 'disadvantage';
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
    /** 卡圖代號；不給或載不到就用暫代卡圖 */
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

export type TallyCardEvent =
    | { type: 'press'; id: string }
    | { type: 'longPress'; id: string }
    /** 只有 draggable 時發；拖曳本體由畫面自己做 */
    | { type: 'dragStart'; id: string; x: number; y: number }
    | { type: 'blocked'; id: string; why: 'locked' | 'unowned' | 'unavailable'; reason: UiText };

export interface TallyCardOptions { size: TallyCardSize; draggable?: boolean }

export interface TallyFilterOption { id: string; text: UiText; count: number; troopType?: string }
export interface TallyFilterGroup { id: string; options: TallyFilterOption[]; selected: string }

export interface TallyCardListView {
    /** 換了代號才回到頂端；同代號更新資料會留在原位置 */
    key: string;
    size: 'cell' | 'large';
    /** 已經篩好、排好的結果 */
    cards: TallyCardView[];
    filters?: TallyFilterGroup[];
    empty: UiEmptyView;
}
export type TallyCardListEvent =
    | TallyCardEvent
    | { type: 'filter'; group: string; option: string }
    | UiButtonEvent;
```

呼叫：`mountTallyCard(parent, view, options, onEvent)`、`mountTallyCardList(parent, view, onEvent)`，都回傳 `UiHandle`，單張另有 `place(x, y, 寬)`，高度依比例算。

## 3. 規則

1. **稀有度與等階**：`rarity` 決定右上字章；外框七階由元件拿 `rarity`＋`stars` 查現有規則表，各組不傳外框顏色。
2. **比例固定 287:142**，三種尺寸同一張臉，只差顯示哪些欄位。

| 尺寸 | 直拿寬 × 高（css px） | 顯示 |
|---|---|---|
| `hand` 手牌 | 由戰場版面給 | 兵種章、名稱、稀有度、兵糧、短字 |
| `cell` 卡組格 | 168 × 83，一排兩張 | 加星級、數量、角標 |
| `large` 圖鑑大卡 | 343 × 170 | 全部，含持有者與原因 |

3. **狀態**：鎖定＝鎖頭加原因；未擁有＝卡圖變剪影、看得到名稱與取得方式；不能用＝變暗加短字。選中可與任何狀態並存，用外框加勾，不只換顏色。
4. **按到鎖定、未擁有、不能用的卡**發 `blocked` 並帶原因；圖鑑要看詳情就照樣開。
5. **角標三種**：推薦、優勢、劣勢，圖形不同並附文字，不只靠顏色。一張卡只掛一個。元件不算相剋，由畫面傳入。
6. **一行原因**在 `large` 直接寫在卡上；`cell` 寫在卡下方，該列因此加高 20 css px；`hand` 只掛角標，長按看原因。
7. **缺圖**：用共用暫代卡圖，卡名照樣在。玩家畫面不寫「占位圖」；缺圖清單只進開發紀錄。
8. **數量**：1 張不寫，2 張以上寫「×N」。
9. **列表**：只畫看得到的卡，捲出去的回收再用；圖離開畫面就歸還。篩選列固定在上方可左右滑，按了只發事件，篩選與排序由畫面做完再傳回來。
10. **不顯示總戰力**，接口也沒有這一欄。

## 4. 測試與驗收

- 邏輯測試：三尺寸欄位取捨、七階外框對應、`blocked` 三種原因、星數截斷、更新資料後捲動位置、300 張時同時存在的卡節點數。
- 展示頁：三尺寸 × 一般／選中／鎖定／未擁有／不能用／缺圖／長英文，直橫各一。

## 5. 請專家裁定

| 問題 | 建議 |
|---|---|
| 圖鑑大卡要不要改直式大圖 | 先維持橫式同比例，與戰場一致；直式等七階外框美術到位再議 |
| 七階外框正式圖 | 排美術，每階一張可拉伸的框，補圖不必改接口 |
| 換的順序 | 出征選卡 → 虎符總覽 → 兵種圖鑑；戰場手牌由戰場組排 |
