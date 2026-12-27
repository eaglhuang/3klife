# 飄字、彩帶是否用共用物件池（讀碼，cloud/stack-1230-a 一帶）

## 有用池
- 戰場傷害飄字：`core/systems/FloatTextSystem.ts`（服務 `ServiceLoader.ts:244`，idle／active 兩組池）。
- 兵力（SP）回收飄字：`battle/views/UnitRenderer.ts:1617`（PageNodePool）。
- 打工小遊戲（含採藥、奉茶）：`ui/life/work/WorkFloatText.ts:15`（PageNodePool）。
- 結算彩帶：`ui/components/VictoryConfettiPool.ts`。

## 沒用池（每次建立、演完銷毀）
- `ui/core/FloatTextPlayer.ts:92` 建節點、`:147` 銷毀（搜不到任何呼叫端，目前等於沒人用）。
- `ui/components/LordInteractionPanel.ts:127` 起的 `showFloatLines`，`:144` 演完銷毀。

本文只列位置，沒有改。名稱搜尋找的，可能有漏（自己寫 tween＋destroy、名稱不含 Float／Toast 的演出）。
