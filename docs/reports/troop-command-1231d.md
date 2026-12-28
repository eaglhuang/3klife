# 統軍加成 1231d：歷史武將學府強度

底版：1231c 暫存 commit 7eecc29e1e（../cmd19）。補丁：docs/patches/troop-command-1231d.patch（相對 7eecc29e1e，apply --check 通過）。
不動 RuleVersion.ts、戰鬥指紋（一致）、存檔欄位。只在 ?troopCommand=1 生效。

## 1. 數值與來源
- 畢業生平均：舊底版 r13 學府結業 180 局（三練法各 60），評等 C152 B15 A6 S7（scratchpad/academy-grad-run-1231b.txt 評等列加總）。
- 強度 S1／A.75／B.5／C.25：平均＝57/180≈0.317；歷史武將預設 0.35＝平均＋一點（資料檔 historical.academy 寫明來源，暫定）。

## 2. 判斷與接線
- 歷史武將判斷：isHistorical === true（core/systems/TroopCommandLobbyInput.ts:74；欄位來自 generals.json，273 位皆為 true）。
- 子嗣：StarterSeedlingService 不寫 isHistorical，取不到即非 true，學府強度為 0（測試覆蓋）。
- 有評級者以評級為準；名冊路徑經 GameSession.getBattleConfig，敵將與內建武將經 BattleSceneLoader.ts:477 的 withTroopCommandLobby，敵我同規則。
- 強度欄位 academyStrength 只在學府評級缺值時使用（TroopCommandBonus.ts academy 分支）。

## 3. 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦 34 條全過（新增 4 條）；相關既有 105 條全過；bypass 無新增；指紋一致；全 0 係數逐位元相同仍綠。

## 4. 未確認／送裁
- 名冊武將是否保留 isHistorical 欄位只由 buildBattleConfig 的展開推斷，未做端到端實機驗證。
- BattleSceneLoader 的新接線未有單元測試，只測了 helper。
- 0.35 與資料檔樣本都是舊底版（r13）量測，新底版需重量後更新。
