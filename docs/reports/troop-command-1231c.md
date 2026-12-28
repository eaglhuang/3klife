# 統軍加成 1231c：大廳三來源接戰場

底版：r19 c04cd9af5b ＋ 1231b 補丁（暫存 commit 5ea875ff92，worktree ../cmd19）。1231a 已在 r19 內。
補丁：docs/patches/troop-command-1231c.patch（相對 5ea875ff92；git apply --check 通過）。套用順序 r19 → 1231b → 1231c。
不動 RuleVersion.ts、戰鬥指紋（rule-ver-fingerprint 一致）、存檔欄位。

## 1. 資料路徑
- 大廳組輸入：core/systems/TroopCommandLobbyInput.ts（新檔）。GameSession.getBattleConfig 掛到 troopInput。
- 戰場讀取：GeneralUnit.troopInput（記憶體，不進存檔）→ battle/shared/TroopCommandInputs.ts troopCommandInputOfGeneral。
- 中斷撿回：重播時再呼叫 createGeneral→getBattleConfig 重組 troopInput，digest 抓差異。官階顯示值＝舊值＋1，只在 troopCommandRankOf。

## 2. 讀得到／讀不到
| 來源 | 狀態 | 來源 |
|---|---|---|
| 學府評級 | 讀得到 | 名冊 academyGraduateHistory 最後一筆 grade |
| 裝備 | 讀得到 | 統一物件庫穿戴列（deriveGeneralBackpack）→ 定義表 stats 加總 |
| 戰功稱號 | 讀得到 | 名冊 battleRecord.milestones 已達成數 |
| 名聲、官階、奧義、精力、六圍(luk/cha/pol) | 讀得到（既有） | 同 1231b |
| 道具、人脈、心情 | 讀不到 | 係數>0 時守門測試紅 |
| 戰法、世家、虎符、血脈、適性 | 已生效，排除 | 同 1231b |

## 3. 不重複計算
- 裝備：equipGear 只寫物件庫，戰場不合入裝備數值，未重複。稱號：meritCommandBonus 只用於帶兵上限與 UI，不進小兵攻防。

## 4. 送裁
1. 裝備增量未用 applyEquipBonuses：它的槽位映射（武器→武力、智力各一個單值）與 GearDefinitions 表上各屬性數值不同（例：SSR 青龍偃月刀表上 str 92、int 55）。目前照表加總；若要改用 applyEquipBonuses 需企劃定單值。
2. 裝備除數 600 是依 applyEquipBonuses 模型的暫定值，表加總後需重算。
3. 舊存檔沒有 academyGraduateHistory 的武將，學府評級不設（強度 0）。是否補算請裁。
4. E 線 CommandRatingSource 沒有 troopInput 欄位（CommandContext 只有 tally／strategist／terrain／weather，算的是 BattlePowerRating），未改。是否要把統軍乘數放進 E 線評價請裁。
5. 敵將不走大廳（無名冊），三個大廳來源為 0；敵我同規則函式已接，但敵方強度目前只來自六圍／名聲／官階。
6. 稱號 norm 10、學府表 S～C 為暫定值，未做數值平衡。

## 5. 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦：TroopCommandBonus 13 條＋TroopCommandBattle 17 條（新增 7 條：學府／裝備／稱號組輸入、官階換算、三來源改變小兵攻擊、敵我同規則、中斷重建一致）全過。
- 相關既有 101 條全過；check-resource-bypass、check-api-bypass 無新增；rule-ver-fingerprint 一致。
- 全 0 係數固定種子 1、7、42 整場戰鬥逐位元相同（既有測試仍綠）。
- 守門測試更新：無資料來源清單改為 item、network、mood；守門紅的例子改用 mood。
- 中斷撿回只以「同設定重建後整場紀錄一致」單元測試覆蓋，未跑實機 resume。
