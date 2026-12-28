# 計中計／假情報 第一版

## 查重
沒有同功能。`IntelService` 只做情報購買（預演下一季）；任務 `DIP_ALLIANCE_NEIGHBOR` 會解鎖 `false_intel_channel`，在 assets/tools/tests 內沒有讀它的程式。其他「反間」是司馬懿奧義與任務劇情文字。

## 規則（`FalseIntelService.ts`，預設關）
- 需已解鎖 `false_intel_channel`；目標須為存活的他國。
- 亂數由呼叫端給；`rng() < believeChance` 即敵方信了。
- 信了：濾掉該國該季對玩家的 war／scheme／assassination 事件；其他事件不動。識破：照常。
- 未改存檔、價格、翻譯、戰鬥規則、台詞；尚無任何呼叫端。

## 待裁
1. 信了的機率（資料檔沒有；`intel-purchase.json` 的 accuracy 是探子準確度，沒有挪用）。
2. 信了的效果是否為「敵對行動撲空」（目前為提案），或改成轉打他國、降邊境兵力。
3. 放假情報的花費、冷卻、每季次數、可否重擲。
4. 識破有無反噬（邦交等）。
5. 任務成功效果的 intel +35 是否要與此連動。

## 差什麼
- 季結算接線：`directWorldStage` 出事件後、套效果前呼叫 `applyFalseIntel`；`IntelService` 預演也要套同一結果。
- rng 要用可重現的種子，避免讀檔重洗。
- 結果與 `false_intel_channel` 解鎖的存取（涉及存檔，未做）。
- UI 與四語系文字。
