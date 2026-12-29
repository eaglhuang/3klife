# 5478 轉交說明：開場六位少年不用成年立繪（LobbyScene 等）

範圍：LobbyScene.ts 本次只讀，未進補丁。以下改法在工作樹暫套、`tsc` 單檔檢查無新增錯誤後已還原（`git checkout -- assets/scripts/ui/scenes/LobbyScene.ts`）。原始行號以 origin/cloud/v66-r62 為準。

## 新增檔（已進補丁）

- `assets/scripts/core/systems/YouthPortraitArt.ts`：純邏輯。六位名單、路徑鏈、`isYouthId`、`youthFaceCrop`（chibi 裁臉）、`fitContainToFrame`（contain 置中，中心原點 0,0）、`borrowYouthArt`（依鏈借圖，永不回成年路徑）。
- `assets/scripts/ui/core/YouthPortraitLoader.ts`：cc 端。`isOpeningYouth(id)`＝`isFirstYearReworkOn() && isYouthId(id)`；`borrowYouthOpeningPortrait(id)`；`borrowShowcasePortrait(id)`（亮相頁用，少年走少年圖，其餘走 `borrowGeneralPortrait`）。資源走 `services().resource`，借出的圖 `release()` 還。
- 測試：`tests/YouthPortraitArt.test.ts`（15 案，含失敗退路、成年圖全部可載時仍不取成年圖）。

## 已改（進補丁）

- `assets/scripts/ui/core/AvatarTalkBubble.ts:36`（新增 import 一行）與 `:398`：少年（`isOpeningYouth`）改取 `borrowYouthOpeningPortrait`，其餘照舊。
  - 判定依據：`isFirstYearReworkOn()` ∧ 六少年名單（`core/systems/FirstYearFlow` 的 `youthIds` 與 `YOUTH_PORTRAIT_IDS` 同一份）。呼叫者：`bindAvatarTalk` 的 `AvatarTalkBubble.ts:159`，以及 `LobbyScene.ts:4120/4127` 的 `showAvatarTalk`。
  - 未限第一年（`isCivilianYear()`）。若要只限第一年，改 `isOpeningYouth` 內加 `session.isCivilianYear()`。

## LobbyScene 需要的改法（未進補丁，請另派或由主線套）

需要的 import（加在原 265 行之後）：

```ts
import { borrowShowcasePortrait, borrowYouthOpeningPortrait, isOpeningYouth } from '../core/YouthPortraitLoader';
import { fitContainToFrame } from '../../core/systems/YouthPortraitArt';
```

1. 原 992 行，亮相頁的借圖來源（亮相頁六位就是少年，這是主要成年圖來源）
   - 原文：`    private readonly _showcaseArt = new PortraitBorrows(borrowGeneralPortrait);`
   - 改成：`    private readonly _showcaseArt = new PortraitBorrows(borrowShowcasePortrait);`
   - 6685、6747 的 `_showcaseArt.load` 不用改，經此生效。

2. 原 8518 行（`_applyFramePortraits` 內，`const id` 在 8517 之後），預設借圖加少年分支
   - 原文：`                const [portrait, marks, headBounds, bodyCenters] = await Promise.all([loadPortrait ? loadPortrait(key) : borrowInto(sprite.node, () => borrowGeneralPortrait(key)), this._loadFaceMarks(), this._loadPortraitBounds(), alignBody ? this._loadBodyCenters() : Promise.resolve(null)]);`
   - 改成（前面多一行 `youth`）：
     ```ts
                    const youth = isOpeningYouth(id);
                    const [portrait, marks, headBounds, bodyCenters] = await Promise.all([loadPortrait ? loadPortrait(key) : borrowInto(sprite.node, () => youth ? borrowYouthOpeningPortrait(id) : borrowGeneralPortrait(key)), this._loadFaceMarks(), this._loadPortraitBounds(), alignBody ? this._loadBodyCenters() : Promise.resolve(null)]);
     ```

3. 原 8522 行，成年回退要擋掉（loadPortrait 回 null 時原本會借成年頭像）
   - 原文：`                const frame = portrait ?? await borrowInto(sprite.node, () => borrowGeneralAvatar(key));`
   - 改成：`                const frame = portrait ?? (youth ? null : await borrowInto(sprite.node, () => borrowGeneralAvatar(key)));`
   - 少年取不到圖時 `frame` 為 null，走原本 `if (!frame) { sprite.enabled = true; return; }`，露出版面預設圖（見「沒驗到」）。

4. 原 8535 行，少年用 contain 置中，不走頭部對位（頭部對位資料是成年立繪的）
   - 原文：`                    ? headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)`
   - 改成：`                    ? youth ? fitContainToFrame(size.width, size.height, spec.frameWidth, spec.frameHeight) : headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)`

5. 原 3781 行（主將頭像框，新發現）：預設主將 `leadId` 是 `zhao-yun`（`data/first-year-flow.json` 的 `leadId`，少年）。開場主將若是少年，這裡會借成年頭像。
   - 原文：`                void borrowInto(sprite.node, () => borrowGeneralAvatar(leadId)).then((frame) => {`
   - 改成：`                void borrowInto(sprite.node, () => (isOpeningYouth(leadId) ? borrowYouthOpeningPortrait(leadId) : borrowGeneralAvatar(leadId))).then((frame) => {`

## 逐處檢查結論

| 位置 | 原文重點 | 結論 |
|---|---|---|
| 4961 | `openingLetterText`：信件文字 | 不需改（純文字，無立繪） |
| 6681 | 亮相標題 `heading_first_year` | 不需改（文字；圖由 992 處理） |
| 2992 | `enrollNotYet` 名單判斷 | 不需改（邏輯，無立繪） |
| 3189 | `setWaitingForAdults` 名單判斷 | 不需改（邏輯，無立繪） |
| 3367 | `entry.available(youthIds)` 選週次 | 不需改（選週次；顯示由 `LifeWeekEntry` 負責，未查，列待查） |
| 6336 | `redFace` 紅顏畫廊，走 `_applyFramePortraits` 無 loadPortrait | 不需改（非少年；改法 2、3、4 對非少年無影響） |
| 13437 | 轉蛋橫幅 `borrowGeneralPortrait(generalId)` | 待確認：若宿命池／轉蛋會出現六少年，改為 `borrowShowcasePortrait(generalId)`（同型別，可直接換）；未驗 |
| 3781 | 主將頭像框 | 需改（見改法 5） |

## FirstYear 其他檔

- `assets/scripts/ui/coreux/FirstYearMeetPage.ts:35`：`people: [{ id: generalId, headId: generalId, name }]`，會顯示少年頭像。
  - 實際取圖在 `assets/scripts/ui/coreux/UxPainter.ts:375`：`slot.square ? borrowGeneralAvatar(id, false) : borrowAvatarTalkHead(id)`，`square: true` 時借成年頭像。
  - 建議改（一行，需另派，UxPainter 不在本次允許檔）：
    `void borrowInto(slot.face.node, () => (isOpeningYouth(id) ? borrowYouthOpeningPortrait(id) : slot.square ? borrowGeneralAvatar(id, false) : borrowAvatarTalkHead(id)))`，並 import 兩個函式。
- `assets/scripts/ui/core/FirstYearAcademy.ts:29`：`firstYearYouthCandidates`，只回候選名單，不顯示圖。不需改。

## 沒驗到

- 實機畫面（Mask、版面、contain 後的位置與頭部比例）。
- `sprite.enabled = true` 露出的版面預設圖是不是成年圖（未查場景檔）。
- `UxPainter.ts:375` 的改法未套、未編譯。
- 13437 轉蛋橫幅是否會出現少年，未查。
- `LifeWeekEntry` 的選週次卡是否顯示立繪，未查。
