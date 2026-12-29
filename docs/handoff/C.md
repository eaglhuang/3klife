# C 線交接（城市／官職／打探／升級）

## 進度與最後提交
- 最後推送：`95e06dfd28`（cloud/C-resource，接線第二版草稿）。之前的重要提交：`0ec7103bea`（升級介面）、`a8b242c0cc`（打探價格）、`049d122a1a`（打探三級）、`ff1e632685`（全部自動任命）、`09dfed3bb9` 與 `f6a20fb05e`（升級提示）。
- 所有補丁都在 `docs/patches/`，格式是增量或整組（見下表）。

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

## 還沒做完或要注意
- 打探價格的 5 項測試在併 r41 的底上失敗：需要套 merge-r38-followup（測試要加 `&intelOn=1`，IntelPurchaseModel 型別補 `purchase`）。
- 打探按鈕目前不是由任何畫面呼叫；按鈕接上前 `CityScreenApi.scoutCity` 不應上線。
- 「首次升級免費只看經驗」與現行規則相符；雲端的首階門檻 40 與我們的 20 不同，保留我們的規則。
- 升級頁已拿掉「民生」；畫面端 `CityStatusPanel.ts` 仍讀費用與暫停，本機要處理。
- 上季資料 `lastSeason` 沒有來源，維持空陣列；升級費用與被圍、治安暫停不做（規則沒有）。
- 規則指紋：共用規則已改動，RULE_VER 仍是 50，要總PM 決定是否升版（我沒動 RuleVersion）。

## 怎麼跑測試
- 型別：`npx tsc -p tsconfig.test.json --noEmit`（目前既有 1 個錯誤：IntelPurchaseModel.ts:203）。
- 單套：`timeout 270 bash ../run.sh CityDevelopment.test CityScoutTier.test CityUpgradeInterface.test CityCloudWiring.test`
- 守門：`node tools_node/check-resource-bypass.js`、`check-api-bypass.js`（基線 143）、`i18n-requests-check.js`、`rule-ver-fingerprint.js`（必須印「一致」）。
- 不跑全套件。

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
