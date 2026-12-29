# 5478 轉交說明：開場六位少年不用成年立繪（LobbyScene 需要的改法）

範圍：LobbyScene.ts 本次只讀，不進補丁。以下行號以 origin/cloud/v66-r62 工作樹為準。

## 一、本次已改（進補丁）

- `assets/scripts/ui/core/AvatarTalkBubble.ts`
  - 全域判定拿掉：不再 import `isOpeningYouth`，不再依 `isFirstYearReworkOn` 換圖。
  - `bindAvatarTalk(node, id, opts?)`（:158）：`opts.youth === true` 才取少年圖；每次綁定都重寫旗標（:162），換人或改綁成成年不沿用舊旗標；解綁（:173）清成 `{id:'', youth:false}`。
  - `showAvatarTalk(anchor, id, situation, opts?)`（:177）：第 4 參數帶 `{ youth }`，傳給 `presentBubble`（:192）。點頭像觸發（:167）沿用綁定時的旗標。
  - 頭像快取鍵依身分分開（`avatarTalkHeadKey`，:472）：先帶少年、後不帶，不串用。
  - 取圖：`loadAvatarTalkHead(id, youth, { youth: borrowYouthOpeningPortrait, adult: borrowAvatarTalkHead })`（:407）。
- 新增純邏輯 `assets/scripts/core/systems/AvatarTalkHeadSource.ts`（`avatarTalkHeadKey`、`loadAvatarTalkHead`）。
- 新增測試 `tests/AvatarTalkYouthHead.test.ts`（6 案）。先紅後綠：模組未建時紅；建模組後，源碼守門案紅，改 bubble 後綠。
- 沒帶旗標的呼叫（showPairTalk、showAvatarBubbleText、既有所有 bindAvatarTalk 呼叫）行為與原本相同（成年頭像）。

## 二、LobbyScene 必改（未進補丁，請另派或由主線套）

前提：亮相頁（`InitialShowcaseController`，prefix `showcase`）確實有 bindAvatarTalk，經 `_applyFramePortraits` 的 8509 綁定，所以要帶旗標。

需要的 import（加在原 265 行之後）：

```ts
import { borrowShowcasePortrait, isOpeningYouth } from '../core/YouthPortraitLoader';
import { fitContainToFrame } from '../../core/systems/YouthPortraitArt';
```

1. 992 行：亮相頁立繪來源（必改）
   - 原文：`    private readonly _showcaseArt = new PortraitBorrows(borrowGeneralPortrait);`
   - 改為：`    private readonly _showcaseArt = new PortraitBorrows(borrowShowcasePortrait);`
   - 少年走少年圖，其餘照原本。6745 的 `_showcaseArt.load` 不用改。

2. 8509 行：亮相頁小頭的點擊說話要帶少年旗標（必改）
   - 原文：`            bindAvatarTalk(holder, key.replace(/_portrait$/, '').replace(/_/g, '-'));`
   - 改為：
     ```ts
            const talkId = key.replace(/_portrait$/, '').replace(/_/g, '-');
            bindAvatarTalk(holder, talkId, { youth: prefix === 'showcase' && isOpeningYouth(talkId) });
     ```
   - 不改這行：少年點頭像時小頭會是成年頭像（沒帶旗標就是原本行為）。

3. 8522 行：成年頭像回退要擋掉（必改）
   - 原文：`                const frame = portrait ?? await borrowInto(sprite.node, () => borrowGeneralAvatar(key));`
   - 改為（在 8517 的 `const id` 之後加一行 `const youth = prefix === 'showcase' && isOpeningYouth(id);`）：
     ```ts
                const frame = portrait ?? (youth ? null : await borrowInto(sprite.node, () => borrowGeneralAvatar(key)));
     ```
   - 少年取不到圖時 frame 為 null，走 `if (!frame) { sprite.enabled = true; return; }`，露出場景預設剪影（見第四節）。

4. 8535 行：少年用 contain 置中，不走成年頭部對位（必改）
   - 原文：`                    ? headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)`
   - 改為：`                    ? youth ? fitContainToFrame(size.width, size.height, spec.frameWidth, spec.frameHeight) : headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)`

5. 8518 行：不需改。亮相頁一律帶 `loadPortrait`（6745），所以不走 8518 的成年分支。

## 三、另案（不列本次必改）

- 3780–3781 行：大廳主將頭像框（`bindAvatarTalk(holder, leadId)` 與 `borrowGeneralAvatar(leadId)`）。開場主將若是少年會借成年頭像。**另案，等總PM 裁。**

## 四、逐處檢查結論

| 位置 | 結論 |
|---|---|
| 亮相頁是否有 bindAvatarTalk | 有，經 `_applyFramePortraits` 8509 綁定 → 需改（第二節 2） |
| 8557、8866 行（`_applyRowAvatars` 等 bindAvatarTalk） | 非開場亮相頁，不需改（呼叫端未逐一查） |
| 4120、4127 行（`_lobbySpeak`、`_thankForGift`） | 非開場少年頁，不需改 |
| 6336 行紅顏畫廊、9731 行俘虜窗 | 非亮相 prefix，youth 旗標為 false，不需改 |
| 13437 行轉蛋橫幅 `borrowGeneralPortrait` | 未驗，若宿命池會出現六少年再換 `borrowShowcasePortrait` |
| `FirstYearMeetPage` → `UxPainter.ts:375` | 不在 LobbyScene，未改、未編譯（方向同上：少年走 `borrowYouthOpeningPortrait`） |
| 確認畫面 | 目前沒有 bindAvatarTalk 呼叫，不需帶旗標 |

## 五、灰剪影預設圖（觀察）

- `assets/resources/sprites/ui_avatars/unknown_avatar_m.png`：256×256（1:1）。男，披甲、肩寬，看起來是成年武將，不像少年。中性：否。
- `assets/resources/sprites/ui_avatars/unknown_avatar_f.png`：256×256（1:1）。女，雙髻加髮簪、長髮，較像少女，但也不明確。中性：否。
- 兩張都是無臉＋發光問號，臉部沒有資訊。
- 框 280×380 用 contain 置中：1:1 會變成 280×280，不拉長。

## 沒驗到

- 實機畫面（Mask、版面、contain 後位置）。
- 8522 之後 `sprite.enabled = true` 露出的場景預設剪影是不是成年樣子（未查場景檔）。
- LobbyScene 改法未套、未編譯。
- 13437、8556 的呼叫端未查。
