# 戰場每打一場多約 3MB：清單與修法（底 stack-1228-b e490c2534f）

**結論：找到七處「自己建了引擎資源、離場沒銷毀」並補上。照推算斬擊特效貼圖占最多（約 2MB），不一定解釋得完實測的 3MB。沒有實機，補完是否就不漲要本機量。**

| # | 檔案 | 漏什麼 | 大小估計 | 修法 |
|---|---|---|---|---|
| 1 | `battle/views/SlashShotView.ts`（frameFor） | 每場重建斬擊／命中貼圖 | 全用到約 2MB（煙霧 512² 占 1MB） | dispose()，由 UnitRenderer.onDestroy 呼叫；貼圖框設 `packable=false`，免得銷毀到動態合圖 |
| 2 | `battle/views/ArrowShotView.ts`（ensureLoaded） | 箭矢貼圖 | 0.01MB | 同上 |
| 3 | `battle/views/effects/BuffGainEffectPool.ts` | 3 個池各 7 個材質＋1 網格，沒有 onDestroy | 小緩衝 | 加 onDestroy；載入中途離場也放掉 |
| 4 | `battle/views/UnitRenderer.ts`（onLoad） | 方塊／圓盤／光環網格 | 小緩衝 | 併入 releaseOwnedMaterials |
| 5 | `battle/views/SceneBackground.ts` | 底圖與暗邊的 2 個網格（貼圖材質原本就有放） | 小緩衝 | 併入原本的延後銷毀 |
| 6 | `battle/views/BoardRenderer.ts` | 5 個場景特效材質、閃光與格子網格、備援貼圖 | 小緩衝 | onDestroy 放掉 |
| 7 | `ui/core/PremiumSortieSkin.ts`（編制頁底圖） | 每開一次編制頁包一張新貼圖，只還了租約 | 依底圖尺寸 | 記使用人數，最後一張卡銷毀才銷毀 |
| 另 | `ui/components/ShadowBackground.ts` | 每次重畫一張新貼圖、舊的不放 | 每張最多 256² | 重畫與 onDestroy 時銷毀 |

大小是由圖檔尺寸×4 推算，不是量到的。

## 沒做／沒查
- 這些是**換場景**才漏的。場內「再來一場」不換場景、上面的物件會重用；那條路徑沒另外找到漏點。
- 戰場大招切入的程式剪影貼圖（只有缺圖時建、很小）沒改。
- 大地圖、生活頁、圖鑑等非戰鬥頁的 `new Texture2D` 沒逐一查。
- 沒碰本機在改的檔。

## 驗證
- 覆核抓到的兩點（動態合圖、離場後才載完的棋盤素材）已補。
- 新測試 `tests/BattleAssetRelease.test.ts`（3 條，只釘接線，不能實跑引擎銷毀）。
- tsc、型別全檢同乾淨底、RULE_VER 指紋一致。全測 23699 過、6 紅（和乾淨底同樣 6 條）。
- **本機請驗**：連打四場看記憶體是否持平；斬擊、箭、治療環、水攻等特效第二場仍有畫面；反覆開關編制頁底圖仍在。
