# Q 戰場載入層：小兵＋獨立馬＋騎乘（soldier-horse-loop-r1）

狀態：REVIEW（Cocos 實機未驗證，所有項目都不標 PASS）。

## 旗標（q-wire.json，預設全部 false）
- `qGeneralEnabled`：武將走 Q（`qGeneralSpineConfig`）。
- `qTroopEnabled`：小兵隊伍走 Q（`qSoldierSpineConfig`，UnitRenderer `troopSpine`）。
- `qHorseEnabled`：騎手＋獨立馬組裝計畫（`planHorseRider`）。
- 三者互相獨立；全關時 UnitRenderer 不載 manifest（`loadQWire` 直接返回），走舊骨架，不碰 registry。
- 理由碼：`disabled`（武將）、`troop_disabled`（小兵）、`horse_disabled`（馬）。

## 條目種類
- manifest 有 `kind` 用 `kind`；沒有則 `inferKindFromId`：`soldier_*`→小兵；`horse_*` 或 `<武將>__horse_<skin>`（如 `ma_dai__horse_bay`、`machao__horse_bay`）→獨立馬；其餘→武將。

## 獨立馬組裝（未接進 UnitRenderer）
- 騎手 `ma_dai`／`machao` 必須 `kind=general`、非騎乘一體包、ridingTier>0，`horse` 欄位指向 kind=horse 條目。
- 馬 skin：bay／sheet／war；請求的不在馬上 → 退到 bay → 依序 → default。
- 馬必須有 `mount_seat`（馬圖座標，不換算）；缺則 `horse_mount_seat_missing`。
- 騎手綁在馬的 `saddle` 骨上：**manifest 無法驗證骨架是否真有此骨，標 REVIEW**。

## 未做（見結果檔「需 Sonnet 判斷」）
- UnitRenderer 尚未呼叫 `planHorseRider`；雙骨架同步與騎手 attach 方案未定。
- 真實 bundle manifest 不在本 repo，馬條目欄位只用假 manifest 測。
- 快取釋放：`QBundleLoader.clear()` 既有（整包釋放）；`shared/QAssetLedger.ts` 提供引用計數＋作用域釋放（純邏輯，已測）；尚未接進 QBundleLoader（需 cc 端 decRef，標 REVIEW）。
