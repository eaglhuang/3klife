<!-- doc_id: doc_other_4294 -->
# 可下滑據點接口草稿（v0.1）

- 狀態：**草稿，等 UIUX專家審**，審過前不做畫面。任務卡 PROG-2-12785。
- 日期：2026-12-25。
- 依據：使用者選定「子功能改成可往下滑的場景長頁，一功能一段，新功能往下接段」。材質同大廳：扁平白瓷加細金邊。
- 共通規則沿用 [ui-kit-interface.md](ui-kit-interface.md)：輸入是資料、輸出是事件，文字傳翻譯鍵。

## 1. 分工

| 誰 | 負責 |
|---|---|
| 據點元件 | 排段、捲動、快速前往、返回鍵、載圖與歸還、掛牌與氣泡外觀、轉向重排 |
| 各組畫面 | 準備段清單、收到事件後開功能 |
| 大廳 | 底列。據點只避開它，不畫也不管 |

新增功能＝段清單多一筆，不改元件。

## 2. 型別

```ts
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
    badge?: { kind: 'dot' } | { kind: 'count'; value: number };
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

export interface HubSection {
    /** 全遊戲穩定代號 */
    id: string;
    title: UiText;
    art: HubByOrientation<HubSceneArt>;
    /** 一段一功能；同功能有多個入口才放多個，第一個是主入口 */
    entrances: HubEntrance[];
    people?: HubPerson[];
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
}

export type HubEvent =
    | { type: 'enter'; section: string; entrance: UiButtonId }
    | { type: 'locked'; section: string; entrance?: UiButtonId; condition: UiText }
    | { type: 'person'; section: string; person: string }
    /** 停在哪一段，畫面可存起來下次用 */
    | { type: 'sectionChange'; section: string }
    | { type: 'back' };

export interface HubHandle extends UiHandle<HubView> {
    /** 引導或跳轉用；到位才結束，找不到回傳 false */
    scrollTo(target: { section: string } | { entrance: UiButtonId }): Promise<boolean>;
    /** 功能頁蓋在上面時暫停動畫；離屏圖照樣歸還 */
    setPaused(paused: boolean): void;
}

/** 等大地圖組的資源管理器；元件只認這兩個動作 */
export interface HubArtPort {
    /** 載不到回傳 null，不丟錯 */
    acquire(artId: string, owner: string): Promise<SpriteFrame | null>;
    release(artId: string, owner: string): void;
}
```

呼叫：`mountSceneHub(parent, view, { art: HubArtPort }, onEvent)`，回傳 `HubHandle`。

## 3. 版面

| 項目 | 直拿 375×812 | 橫拿 812×375 |
|---|---|---|
| 捲動 | 往下滑 | 同樣往下滑，資料同一份 |
| 一段多高 | 寬 375，高依圖比例；建議 3:4，約 500 | 滿寬；建議 812:300，約 300 |
| 返回鍵 | 左下角，底列上方、安全區內 | 左下角，安全區內 |
| 快速前往 | 返回鍵右邊同一列，段名可左右滑 | 同左 |
| 段與段 | 上下圖各留 24 css px 淡出相接，不露接縫 | 同左 |

- 直拿時下一段會露出頂端，玩家看得出還能往下滑。
- 停在哪一段，快速前往就亮哪一個；某段有紅點，它的段名也有紅點。
- 只有一段時不顯示快速前往。

## 4. 行為規則

1. **可按範圍**小於 44 css px 時，由元件自動往外補到 44。入口重疊時以清單後面的優先，測試會列出重疊的入口。
2. **滑動不誤觸**：手指移動超過門檻就算捲動，不發 `enter`。
3. **掛牌**：第一行功能名，第二行狀態。`ready` 用強調色，`busy` 用淡色，兩者都有文字，不只靠顏色。
4. **鎖定**：場景變暗，掛牌換成鎖頭加條件。按了發 `locked`，由畫面提示。
5. **小人**一律走 `GeneralArtView`；缺圖時由它顯示暫代像。氣泡同一段一次只出現一個，輪流換，按小人發 `person`。
6. **更新資料**不跳位置。段被拿掉時停到最近的一段。
7. **不顯示總戰力**，接口也沒有這一欄。

## 5. 載入與釋放

- 打開時先載目前這段，出現後再載前後各一段。
- 離目前這段兩段以上就歸還，因此**最多同時留 5 張場景圖**，停下來時是 3 張。
- 快速前往跨很多段時，中間的段不載。
- 還沒載到：先顯示淡色底、段名與掛牌，入口照樣能按。載入超過 1 秒才出現載入提示。
- 載不到：留淡色底與段名，功能不受影響，缺圖只進開發紀錄。
- 一張 1125×1500 的圖未壓縮約 6.4 MB，5 張約 32 MB；用壓縮貼圖會更低。
- 離屏段的小人與氣泡停止動畫；`destroy()` 歸還全部。

資源管理器的正式接口目前還沒看到。先用現有 `ResourceManager` 做一個薄轉接（以 `owner` 當標籤，用 `releaseByTag` 歸還），等大地圖組定案再換，據點元件與各組畫面都不用改。

## 6. 最小例子

```ts
mountSceneHub(root, {
    key: 'hub.city',
    title: { key: 'ui.hub.city', zhTW: '城中' },
    bottomBar: 64,
    sections: [{
        id: 'smithy',
        title: { key: 'ui.hub.smithy', zhTW: '鐵匠鋪' },
        art: { portrait: { id: 'hub.smithy.p', aspect: 3 / 4 }, landscape: { id: 'hub.smithy.l', aspect: 812 / 300 } },
        entrances: [{
            id: 'hub.smithy',
            title: { key: 'ui.hub.smithy', zhTW: '鐵匠鋪' },
            hit: {
                portrait: { x: 0.2, y: 0.3, width: 0.6, height: 0.5 },
                landscape: { x: 0.35, y: 0.2, width: 0.3, height: 0.6 },
            },
            status: { text: { key: 'ui.hub.smithy_ready', zhTW: '{0} 件完成', args: ['2'] }, tone: 'ready' },
        }],
    }],
}, { art }, (event) => {
    if (event.type === 'enter') openSmithy();
    if (event.type === 'locked') showUiToast({ text: event.condition });
    if (event.type === 'back') closeHub();
});
```

## 7. 測試與驗收

- 邏輯測試：各段位置、目前段判定、載入與歸還的範圍、跨段快速前往、可按範圍補足、入口重疊檢查、更新後位置、轉向後停在同一段。
- 展示頁：開放／鎖定／有紅點／缺圖／載入中／長英文／只有一段／十段，直橫各一。

## 8. 請專家裁定

| 問題 | 建議 |
|---|---|
| 橫拿往下滑還是往右滑 | 往下滑，兩種拿法操作一致 |
| 橫拿要不要另外畫圖 | 要；直式圖硬裁成橫式會切掉招牌。沒有橫圖時先裁直式圖頂著 |
| 快速前往放哪裡 | 返回鍵右邊同一列，拇指按得到，頂部留給場景 |
| 場景隨時段、天氣變色 | v0.1 先不放，等第一個據點做出來再加，屬於新增欄位，不影響已接的組 |
| 第一個據點做哪一個 | 請專家指定，我照樣板圖做 |
