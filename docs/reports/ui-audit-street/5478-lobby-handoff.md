# 5478 轉交說明：開場六位少年不用成年立繪（LobbyScene 需要的改法）

## 已在雲端本機套過（r41 驗證）

- 工作樹：`/home/user/wt-r41`（detached，origin/cloud/v66-r62 = 4863f12e5），補丁 `f2-5478-teen-avatar.patch` 已 `git apply --index --unidiff-zero`。
- LobbyScene 依本文件第二節套用（臨時），之後已 `git checkout --` 還原，不在任何補丁內。
- `npx tsc -p tsconfig.test.json --noEmit`：套前 0 錯、套後 0 錯（rc=0）。注意：此 tsconfig 只含 tests/**，不含 LobbyScene。
- 單檔語意檢查（暫存 tsconfig，files = LobbyScene.ts＋補丁改到的 5 個 assets 檔＋types/cc-env.d.ts）：套前 140 錯、套後 140 錯，新增 0 錯。這 140 錯是既有雜訊（mock cc 與部分檔案型別），只比對清單。
- 相關套件＋守門（106 套件，含 AvatarTalk／Youth／引用 LobbyScene.ts 的測試，加 IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard）：套後 SUM 840 通過 837 失敗 3；原始 LobbyScene 同組也是 840／837／3，同三個失敗（`SeasonInterrupt` 兩案 `parent.addChild is not a function`、`WorldTableS0` 一案，城名隨機），與本次無關。
- 第一次套用時 `AvatarTalk` 源碼守門（`AvatarTalk.test.ts:226`，要求字面含 `bindAvatarTalk(holder, key.replace`）紅；已依第二節第 2 步保留該字面前綴，改綠。未改測試、未改行數基準（LobbyScene 行數守門未紅）。
- `@ccclass('LobbyScene')` 下一行仍是 `export class LobbyScene`。
- 沒驗到：實機（Mask 是否裁字、280×380 置中、暫代像位置）、cc 執行期的圖載入、`resolveYouthName` 在引擎裡讀 `data/generals` 的結果、13437、8556、UxPainter 呼叫端。

## 一、本次已改（進補丁）

- `assets/scripts/ui/core/AvatarTalkBubble.ts`
  - 全域判定拿掉：不再 import `isOpeningYouth`，不再依 `isFirstYearReworkOn` 換圖。
  - `bindAvatarTalk(node, id, opts?)`（:158）：`opts.youth === true` 才取少年圖；每次綁定都重寫旗標（:162），換人或改綁成成年不沿用舊旗標；解綁（:173）清成 `{id:'', youth:false}`。
  - `showAvatarTalk(anchor, id, situation, opts?)`（:177）：第 4 參數帶 `{ youth }`，傳給 `presentBubble`（:192）。點頭像觸發（:167）沿用綁定時的旗標。
  - 頭像快取鍵依身分分開（`avatarTalkHeadKey`，:472）：先帶少年、後不帶，不串用。
  - 取圖：`loadAvatarTalkHead(id, youth, { youth: borrowYouthOpeningPortrait, adult: borrowAvatarTalkHead })`（:407）。
  - 少年取不到圖時掛寫名字暫代像（`paintHead`，`loadHeadFor` 的 standInName）。
- 新增純邏輯 `assets/scripts/core/systems/AvatarTalkHeadSource.ts`（`avatarTalkHeadKey`、`loadAvatarTalkHead`）。
- 新增測試 `tests/AvatarTalkYouthHead.test.ts`（6 案）。
- 沒帶旗標的呼叫（showPairTalk、showAvatarBubbleText、既有所有 bindAvatarTalk 呼叫）行為與原本相同（成年頭像）。
- r41 另加：`core/systems/YouthPortraitArt.ts`（路徑鏈改空、`fitContainToFrame`、`youthNameFrom`…）、`ui/core/YouthPortraitLoader.ts`（`isOpeningYouth`、`borrowYouthOpeningPortrait`、`borrowShowcasePortrait`）、`ui/core/YouthStandIn.ts`（寫名字暫代像：`mountYouthStandIn`、`clearYouthStandIn`、`resolveYouthName`；`mountYouthShowcaseArt` 本文件不使用）。橢圓圓底，不用 roundRect（UiSelfDrawGuard B1）。
- 名字來源：roster → `data/generals` → 空字串（只畫圓底）。絕不回 id。

## 二、LobbyScene 一套一致的改法（取代舊版二、三節與 r41「LobbyScene 還要改」）

前提：亮相頁（`InitialShowcaseController`，prefix `showcase`）經 `_applyFramePortraits`（8491 起）綁定頭像與立繪。少年一律在 `_applyFramePortraits` 內分流，不在 `_refreshShowcase`（6745）直接 return，也不另外呼叫 `mountYouthShowcaseArt`（那會重複借圖、重複掛節點）。

少年判定：`prefix === 'showcase' && isOpeningYouth(id)`。

流程：有 Q 版 → 等比置中放進框（contain）；沒有 Q 版 → 掛寫名字暫代像，sprite 隱藏，不露成年頭像。

### 0. 新增 import（原 265 行 `borrowGeneralPortrait` 那行之後，共 3 行）

```ts
import { borrowShowcasePortrait, isOpeningYouth } from '../core/YouthPortraitLoader';
import { fitContainToFrame } from '../../core/systems/YouthPortraitArt';
import { clearYouthStandIn, mountYouthStandIn, resolveYouthName } from '../core/YouthStandIn';
```

（`borrowGeneralPortrait` 仍有其他用途，不移除。）

### 1. :992 亮相頁立繪來源（必改）

- 原文：`    private readonly _showcaseArt = new PortraitBorrows(borrowGeneralPortrait);`
- 改為：`    private readonly _showcaseArt = new PortraitBorrows(borrowShowcasePortrait);`
- 少年得 Q 版或 null，其餘照原本。6685 預載、6747 `loadPortrait` 不用改。

### 2. :8509 亮相頁小頭點擊說話帶少年旗標（必改）

- 原文：`            bindAvatarTalk(holder, key.replace(/_portrait$/, '').replace(/_/g, '-'));`
- 改為（整行一行，保留字面前綴，因 `AvatarTalk.test.ts:226` 守門要求）：
  ```ts
              bindAvatarTalk(holder, key.replace(/_portrait$/, '').replace(/_/g, '-'), { youth: prefix === 'showcase' && isOpeningYouth(key.replace(/_portrait$/, '').replace(/_/g, '-')) });
  ```
- 不改這行：少年點頭像時小頭會是成年頭像。

### 3. :8517–8522 少年不走成年回退，沒有 Q 版就掛暫代像（必改）

3a. :8517 `const id = ...;` 之後加一行：
  ```ts
                  const youth = prefix === 'showcase' && isOpeningYouth(id);
  ```

3b. :8522 原文：`                const frame = portrait ?? await borrowInto(sprite.node, () => borrowGeneralAvatar(key));`
  改為：
  ```ts
                  const frame = portrait ?? (youth ? null : await borrowInto(sprite.node, () => borrowGeneralAvatar(key)));
  ```

3c. :8524 原文：`                if (!frame) { sprite.enabled = true; return; }`
  改為（共 12 行，取代原 1 行）：
  ```ts
                  if (!frame && !youth) { sprite.enabled = true; return; }
                  if (!frame) {
                      // 少年沒有 Q 版：畫寫名字的暫代像，不露成年剪影
                      sprite.enabled = false;
                      const name = await resolveYouthName(id);
                      if (seq !== this._avatarSeq.get(prefix) || !holder.isValid) return;
                      mountYouthStandIn(holder, spec.frameWidth, spec.frameHeight, name);
                      return;
                  }
                  if (youth) clearYouthStandIn(holder);
  ```
  - 第二次 seq 檢查：`resolveYouthName` 是非同步，換人或轉向後不能把舊名字掛上去。
  - `clearYouthStandIn(holder)`：少年之後拿到 Q 版，先清掉暫代像。
  - `mountYouthStandIn` 會先清同名舊節點，重建、轉向重畫不會重複掛。
  - 尺寸用 `spec.frameWidth/Height`（SHOWCASE_ROW_PORTRAIT_SPEC = 280×380），不另 import 常數。

### 4. :8535 少年用 contain 置中，不走成年頭部對位（必改）

- 原文：`                    ? headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)`
- 改為：`                    ? youth ? fitContainToFrame(size.width, size.height, spec.frameWidth, spec.frameHeight) : headFit ?? fitPortraitInFrame(size.width, size.height, marks[id], spec)`
- `fitContainToFrame` 回的 x、y 是 0，置中。

### 5. :6707 名字 fallback（必改，文件舊寫 6708，實際在 6707）

- 原文：`            (id) => generals.find((g) => g.id === id)?.name ?? id, (id) => lines[id]?.[0] ?? '');`
- 改為：`            (id) => generals.find((g) => g.id === id)?.name ?? '', (id) => lines[id]?.[0] ?? '');`
- 目的：`entry.name` 不得把 id 印上畫面。暫代像不靠這個名字（它走 `resolveYouthName`）。

### 6. 不改的行（逐條確認）

- :6745–6747 `_refreshShowcase`：不改。六位仍整批交給 `_applyFramePortraits`，`loadPortrait` 仍是 `_showcaseArt.load`。
- :6724–6737 `_releaseShowcaseArt`：加一行（見下，第 7 步）。
- :1877、:6504 重建、轉向：不改。它們先走 `_releaseShowcaseArt`，之後 `_refreshShowcase` 重畫，靠第 3c 步的 `mountYouthStandIn` 先清後掛，不重複。
- :8518 成年分支：亮相頁傳了 `loadPortrait`，不會走 `borrowGeneralPortrait`，不需改。

### 7. :6724 `_releaseShowcaseArt` 清暫代像（必改）

- 在 `_releaseShowcaseArt` 的 for 迴圈內，`if (sprite?.isValid) { ... }` 那行之後加一行：
  ```ts
              clearYouthStandIn(binder?.getNode(`showcasePortraitMask${i}`));
  ```
- 原因：離開亮相頁要拿掉暫代像；此函式已先把 `_avatarSeq` 加一，還在載的那批回來會因 seq 不符而不掛上去（第 3c 步的 seq 檢查）。

### 8. 不掛 `mountYouthShowcaseArt`

- `YouthStandIn.ts` 的 `mountYouthShowcaseArt` 在本次 LobbyScene 不使用（會重借 Q 版、與 `_applyFramePortraits` 重複）。保留給其他呼叫端，本文件不要求。

## 三、另案（不列本次必改）

- 3780–3781 行：大廳主將頭像框（`bindAvatarTalk(holder, leadId)` 與 `borrowGeneralAvatar(leadId)`）。開場主將若是少年會借成年頭像。**另案，等總PM 裁。**

## 四、逐處檢查結論

| 位置 | 結論 |
|---|---|
| 亮相頁是否有 bindAvatarTalk | 有，經 `_applyFramePortraits` 8509 綁定 → 第二節第 2 步 |
| 8557、8866 行（`_applyRowAvatars` 等 bindAvatarTalk） | 非開場亮相頁，不需改（呼叫端未逐一查） |
| 4120、4127 行（`_lobbySpeak`、`_thankForGift`） | 非開場少年頁，不需改 |
| 6336 行紅顏畫廊、9731 行俘虜窗 | 非亮相 prefix，youth 旗標為 false，不需改 |
| 13437 行轉蛋橫幅 `borrowGeneralPortrait` | 未驗，若宿命池會出現六少年再換 `borrowShowcasePortrait` |
| `FirstYearMeetPage` → `UxPainter.ts:375` | 不在 LobbyScene，未改、未編譯（方向同上：少年走 `borrowYouthOpeningPortrait`） |
| 確認畫面 | 目前沒有 bindAvatarTalk 呼叫，不需帶旗標 |

## 五、灰剪影預設圖（觀察）

- `assets/resources/sprites/ui_avatars/unknown_avatar_m.png`：256×256（1:1）。男，披甲、肩寬，看起來是成年武將，不像少年。中性：否。
- `assets/resources/sprites/ui_avatars/unknown_avatar_f.png`：256×256（1:1）。女，雙髻加髮簪、長髮，較像少女，但也不明確。中性：否。
- 兩張都是無臉＋發光問號，臉部沒有資訊。本次少年已不露剪影（第二節第 3c 步），這兩張只剩其他路徑會用到。

## 沒驗到

- 實機畫面（Mask 是否裁掉 280×380 的暫代像、版面、contain 後位置）。
- cc 執行期的圖載入與 `data/generals` 讀取（`resolveYouthName`）。
- 13437、8556 的呼叫端未查。
- `FirstYearMeetPage` / `UxPainter.ts:375` 未改、未編譯。
- 3780–3781 另案未處理。
