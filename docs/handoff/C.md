# C 線交接（城市／官職／打探／升級）

## 進度與最後提交
- 最後推送：`ba34c40ea`（交接檔的補底說明）；本次新增補丁 `docs/patches/city-battle-exp-tribute-switch-r42.patch`。更早的：`95e06dfd28`（cloud/C-resource，接線第二版草稿）。之前的重要提交：`0ec7103bea`（升級介面）、`a8b242c0cc`（打探價格）、`049d122a1a`（打探三級）、`ff1e632685`（全部自動任命）、`09dfed3bb9` 與 `f6a20fb05e`（升級提示）。
- 所有補丁都在 `docs/patches/`，格式是增量或整組（見下表）。
- 出錯紀錄：`024624a63` 與 `f81a7f5d1` 是當時推壞的補丁（只含部分內容）。後面的提交已用完整檔覆寫同路徑，舊提交留在歷史，不要套用舊版。

## 補丁與狀態
| 補丁 | 內容 | 狀態 |
|---|---|---|
| city-*-r26～r34、1232 系列、1228 系列 | 城市、官職、發展、收益表、打探規則、存檔 cityExtra | 已進 r34 以前 |
| city-rulings-1644-r34 | 升級門檻 660／1200、拿掉開店、「我軍」 | 升級門檻與拿掉開店、我軍已進 r35；CityRulings1644.ts 未收（沒有呼叫者） |
| city-npc-scout-1228 | 電腦城依等級成長（開關 npcLocalsScaleEnabled，預設關）、打探規格 | 已收（m337） |
| city-scout-rules-1228 | 只能打探別人的城、打探過才看詳細、跨季記得 | 已收（m339） |
| city-auto-appoint-1911 | 全部自動任命（只補空位） | 已交 r36；v66 正式線待總PM 決定 |
| city-upgrade-hint-1449 / 1449b | 離下一級差距、大城類型、升級二次確認 | 同上，待總PM 決定 |
| city-scout-tier-0158 | 打探扣款改 UI 埠 purchaseCityScout，只開 25 銀 | 已被 1940 取代 |
| city-scout-intel-1940 | 打探三級：城詳細＋該國同級情報，共用 buyIntel | 已交 r37 底；待總PM |
| city-upgrade-iface-0620 | cityUpgradeCheck、applyCityUpgrade 前後數值 | 已交 r38 底；待合 |
| cloud-wiring-0620 / -v2 | 接 CityUpgradeService／CityScoutService 的真來源 | 草稿，未合、未推 feat |
| city-battle-exp-tribute-switch-r42 | A：出戰勝利每座玩家城各給一筆（battle_win，每場 4、每城每季 cap 12，同場只記一次；切磋、教學戰、極速決戰不給）；B：cityTribute 正式開關（預設關，網址 =1 開、=0 關，網址優先） | 底 cloud/v66-r42 `559b4b5f87b259311893d02d81a6126ee9d3a983`；增量（git diff，6 檔，328 行）；待合 |

## 補丁底與套用順序（完整 SHA，接手用）
| 補丁 | 底（完整 SHA） | 增量或整組 | 套用順序 |
|---|---|---|---|
| city-auto-appoint-1911 | cloud/v66-r36 `edeaea6abb885610b616d54c4ce7caedd9297078` | 未確認（待舊 C） | 待舊 C |
| city-scout-intel-1940 | cloud/v66-r37 `e2b6ae75ec9cc95dc8a388f527179d3d054bd7aa` | 未確認（待舊 C） | 待舊 C |
| city-upgrade-iface-0620 | cloud/v66-r38 `235f2a6e0945465e5c1c9f7d3ca085025b39fc77` | 未確認（待舊 C） | 待舊 C |
| city-upgrade-hint-1449 / 1449b | 未標（待舊 C） | 未確認 | 待舊 C |
| cloud-wiring-0620.patch（v1） | 整合分支 `a4132ea58f`（併 r41，私有、未推，公開不可取得） | 未確認（待舊 C） | 第 1 個 |
| cloud-wiring-0620-v2.patch | 同上（v1 套完之後） | 增量，疊在 v1 上 | 第 2 個 |

- 公開可取得的參考底：`cloud/v66-r41` = `d07f168715aa4546014518d46d51eb732055b6a3`（只用來跑聚焦測試，見下）。
- cloud-wiring 的 v1、v2 不能只套在 r41 上：v1 需要 `CityScoutService.ts`、`CityUpgradeService.ts`；v2 需要 `CityCloudAdapter.ts`、`tests/CityCloudWiring.test.ts`，這些不在 r41。
- 「已交 rNN 底」的補丁，表格上的 rNN 即為底；不清楚的一律問舊 C。
- 隊長裁定：r36～r38、1449／1449b、1940、0620 升級介面的內容都已進 `cloud/v66-r41`，之後一律以 r41（新補丁以 r42）為底，不必再套舊補丁。接線以 `mailbox/to-claude/attachments/cloud-qa/cloud-wiring-full.txt` 為準（底＝整合分支併 r41，已驗過）。
- 更正：`a4132ea58f` 是公開分支 `feat/v66-integrate-r33` 的提交（`a4132ea58f62ac4571ecdd5ed574d5ac5ebb989d`），不是私有。

## 還沒做完或要注意
- 打探價格的 5 項測試在併 r41 的底上失敗：需要套 merge-r38-followup（測試要加 `&intelOn=1`，IntelPurchaseModel 型別補 `purchase`）。
- 打探按鈕目前不是由任何畫面呼叫；按鈕接上前 `CityScreenApi.scoutCity` 不應上線。
- 「首次升級免費只看經驗」與現行規則相符；雲端的首階門檻 40 與我們的 20 不同，保留我們的規則。
- 升級頁已拿掉「民生」；畫面端 `CityStatusPanel.ts` 仍讀費用與暫停，本機要處理。
- 上季資料 `lastSeason` 沒有來源，維持空陣列；升級費用與被圍、治安暫停不做（規則沒有）。
- 規則指紋：共用規則已改動，RULE_VER 仍是 50，要總PM 決定是否升版（我沒動 RuleVersion）。

## 子代理與派工規則（使用者規定，即刻生效）
- 子代理一律只用 `lite-reader`（查、讀、摘要）與 `lite-writer`（小改動、跑指令、跑測試），叫的時候不要另外指定 model。
- 要用其他種類（general-purpose、Explore、Plan、claude、fork 等）或 Workflow，必須先寄信向隊長申請：要用哪一種、做什麼、為什麼 lite 做不到、預計幾個；隊長同意才能用。
- 同時最多 2 個子代理。
- 正在跑的非 lite 子代理讓它做完，之後不再開。

## 推檔腳本（push_files，本機用 curl 呼叫同一支 GitHub MCP）
- 腳本放在 `scratchpad/push_files.py`（金鑰由環境代理加上，腳本裡沒有）。用法：`python3 push_files.py cloud/C-resource "提交訊息" 本機檔=倉庫路徑 [本機檔=倉庫路徑 ...]`。
- 只允許 `cloud/C-resource`。推完要 fetch 回來，比對 sha256 一致才算數。
- 被權限機制擋下就停，回報，不換方式。

## 交補丁前固定跑的守門測試
- `FOCUS=IterableSpreadGuard,I18nMissingKeys,UiSelfDrawGuard`（r42 上 11/11）。

## 怎麼跑測試（不依賴 ../run.sh）
在 repo 根目錄（或 `git worktree add --detach ../base <底的完整 SHA>`）：
1. 裝依賴（只裝一次）：`npm ci --ignore-scripts --no-audit --no-fund`
2. 型別：`npx tsc -p tsconfig.test.json --noEmit`（在 `d07f168715` 上 0 錯；舊寫的 IntelPurchaseModel.ts:203 是套了補丁後才出現）
3. 聚焦測試：先建 `tests/_focus-run.ts`（內容見下，不要 commit 進來），再執行：
   `FOCUS=CityDevelopment,CityScoutTier,CityUpgradeInterface,CityUpgradeCard,CityExtraSave npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/_focus-run.ts`
   輸出最後一行 `FOCUS SUMMARY {...}`，看 failed 是否為 0。
4. 不跑全套件。`CityCloudWiring` 要在有補丁的底上跑，同樣的方式把 FOCUS 改成 `CityCloudWiring`。
5. 在 `cloud/v66-r42` 上另跑：`FOCUS=CityBattleWinExp,CityTributeSwitch`，與相關套件（BattleAftermath、BattleClaimDurable、BattleGearDrop、CityAcademyLesson、CityTribute、CityUpgradeCard、CityUpgradeInterface、CityExtraSave、CityDevelopment、CityScoutTier、OfficerAppointModel、V66Switches）合跑 179/179。

`tests/_focus-run.ts`：
```ts
import { TestRunner } from './TestRunner';
import { installReportGuard } from './run-report-guard';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
const files = (process.env.FOCUS ?? '').split(',').filter(Boolean);
(async () => {
    const markReportDone = installReportGuard();
    const runner = new TestRunner();
    for (const f of files) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require(path.join(__dirname, f + '.test.ts'));
        const factories = Object.keys(mod).filter(k => /^create.*Suite$/.test(k) && typeof mod[k] === 'function');
        if (factories.length === 0) { console.log('NO SUITE in', f); process.exit(2); }
        for (const k of factories) runner.register(mod[k]());
    }
    const summary = await runner.runAll(undefined);
    markReportDone();
    console.log('FOCUS SUMMARY', JSON.stringify(summary));
    process.exit(summary.failed > 0 ? 1 : 0);
})();
```

### 驗證紀錄（底 `d07f168715`，接手者自測）
- tsc：0 錯。
- 聚焦：CityDevelopment 37/37、CityScoutTier 10/10、CityUpgradeInterface 14/14、CityUpgradeCard 5/5、CityExtraSave 16/16，合跑 82/82。
- 基底無 cloud-wiring 補丁，所以 CityCloudWiring 16/16 未在公開底驗證；以整合底為準（隊長已在私有底驗 16/16）。
- `npm ci` 約 3.4G（含 node_modules），磁碟充足。

## 踩過的坑
- 補丁要對正確的底：先確認 `cloud/v66-rNN` 的 FETCH_HEAD 哈希，不要憑記憶。
- 併入時，文字衝突常在 GameSession 與 LobbyScene 的 import；成年篩選要同時保留 isAdultAge 與 !isLivingInstructor。
- 「首次升級」「門檻」「費用」這類數字，先看 city-exp.provisional.json 與 r41 規則，不要沿用舊候選值。
- 子代理有時誤呼叫 send_message（被自動模式拒絕，沒送出）；指示裡要明確禁止。
- 誤建過一個空的遠端 session（已封存）。

## 不能碰的檔
- localserver/、shared/、core/systems/nurture、RuleVersion.ts、lock 檔、學府四類（AcademyMobile*、AcademyLessonTimeline*、AcademySessionPage*、AcademyWideSessionLayout*）、ui/world/*（大地圖組）、任何檢查基線檔、主翻譯檔。
- 不加存檔欄位，不改 SAVE_VERSION；不寫 .meta；不做 Set/Map 展開。

## 本機還沒推的東西
- `3klife` 工作目錄有未追蹤檔 `assets/scripts/core/systems/ConfirmGate.ts`、`ResourceFinalBackend.ts`（與 .meta）與 `tools_node/check-resource-bypass.js` 有改動；這些不是 C 線補丁，來源不明，沒有處理，也沒有推。
- 各 worktree（WA～WJ）是分離 HEAD，內容皆已以補丁形式推出；`L/` 是 node_modules，保留。
- `docs/patches/` 的補丁都已推到 cloud/C-resource。
