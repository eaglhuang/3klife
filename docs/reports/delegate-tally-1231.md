# 代打會用虎符（PROG-2-1982）第二版

- 底版：fe7aeec738 + r3 補丁，本機 commit 4556fff9b4（訊息 base-r3）。第一版報告寫的 4556fff9b4 與本機不同，以本機為準。
- 補丁：docs/patches/delegate-tally-1231a.patch（v2 = `git diff 4556fff9b4`，不含 tools_node/，已驗證可套用到底版）。未推送、未升版號、未加存檔欄位。
- 第二版新增（相對第一版）：
  - 正式場景注入：BattleSceneLoader 新增 `delegateTallyHandOf(cards)`；BattleScene 首次開戰與 BattleSceneFlow 再戰兩處寫入 `ctrl.delegateTallyHand`（鄉勇與無目錄 id 的卡不進）。
  - 開關 `delegateTallyEnabled` 仍預設 false，正式遊戲行為不變；無 UI、無設定入口。
  - 未改 BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle。
  - 測試：tests/DelegateTallyWiring.test.ts 由 5 項增為 7 項（新增：注入對齊＋鄉勇排除；注入後開關關仍不放）。
- 檢查：
  - tsc -p tsconfig.test.json --noEmit：無錯誤。
  - check-types-full：與 base-r3 輸出逐行相同（6 筆，皆底版既有）。
  - rule-ver-fingerprint：exit 0，與底版輸出相同。
  - 相關 10 組 suite：84/84 通過。
  - npm run test:unit：24298 通過、1 失敗、4 略過。唯一紅燈為 I18nPermission「版內政策檔可載入；本 PR 對 base 的實際檢查不得有錯誤」，在底版單獨跑同樣紅（1 失敗／4 通過）。
- 模擬（real-roster，auto，T=17，名冊 roster/y2.json，種子 20261227 起連續 200 場，單程序依序跑；代打關＝未設 DELEGATE_TALLY，開＝1）：

| 關卡 | 代打（關） | 代打（開虎符） | 差 |
|---|---|---|---|
| encounter-001（lu-bu） | 34.0%（68/200） | 23.0%（46/200） | −11.0pp |
| theme-canyon-wakou | 69.0%（138/200） | 58.5%（117/200） | −10.5pp |
| theme-flood-fancheng | 81.0%（162/200） | 84.0%（168/200） | +3.0pp |
| theme-night-ruxu | 92.5%（185/200） | 91.5%（183/200） | −1.0pp |
| theme-ambush-bowang | 51.0%（102/200） | 67.5%（135/200） | +16.5pp |

- 注意：encounter-001 與 canyon-wakou 開虎符反而降勝率；名冊只用 y2，未另外比較 y1。未統計虎符實際放出次數，無法確認差異來源。
- 暫定假設（待裁決，同第一版）：seasonFoodUse＝糧草上限/4；enemyFamousVisible＝enemyGeneralUnitId 有值；tallyFoodCost＝checkDeploy 糧耗。
