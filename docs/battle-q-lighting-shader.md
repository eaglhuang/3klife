# 戰場 Q 版共用 Spine 光影 shader：接法與結論

> 日期 2026-12-12。對應規格：`docs/battle-chibi-q-lighting-shader-spec.md`（分支 `grok/battle-q-lighting-spec-r1` @ b7dc859f）。
> 本文說明實作與規格不同之處，以及建議回填規格的段落；規格分支本身沒有改。
> **沒有在 Cocos 編輯器或手機上跑過**，未驗證項目見 §8。

## 1. 檔案

| 檔案 | 內容 |
|---|---|
| `assets/resources/effects/spine-battle-lighting.effect` | 新 effect：世界座標的水平與垂直漸層、全域調色、亮邊、陰影片深淺，並保留閃白 |
| `assets/scripts/battle/shared/BattleLightingMath.ts` | 純邏輯：16 組預設、lerp 與過渡、節點 z 打包和解碼、bounds 合併與騎乘、與 shader 同式的漸層數學 |
| `assets/scripts/battle/shared/BattleLightingSync.ts` | 純邏輯：把全域參數同步寫進全場所有材質實例 |
| `assets/scripts/battle/views/BattleLightingController.ts` | 給戰場呼叫的 Cocos 端 API |
| `tests/BattleLighting.test.ts` | 27 個單元測試 |

不需要 `.mtl`。材質在執行期由 `new Material().initialize({ effectAsset, defines })` 建立，做法和現有的閃白材質相同。

## 2. 合批方案：參考點打包進節點 z

### 2.1 為什麼不用逐實例 uniform

以下是查 Cocos 3.8.8 原始碼（`cocos/spine/skeleton.ts`、`assembler/simple.ts`、`2d/renderer/batcher-2d.ts`）得到的結果：

- **每個元件都有自己的材質實例。** `sp.Skeleton` 會把 `customMaterial` 複製成「每個元件 × 每種 blend」各一份 `MaterialInstance`，快取在 `_materialCache`，key 是 `${type}/${src}/${dst}`。實例建立時複製一次 uniform，之後不再跟著父材質更新。
- **合批時只比對 hash。** `commitMiddleware` 合批的條件是同貼圖、`mat.hash` 相同、索引相連、同 layer。hash 只包含 shader 的 defines 和管線狀態，**不包含 uniform 值**。
- **後果：** 如果用規格的逐實例 `u_boundsMin`/`u_boundsMax`，相鄰而且 hash 相同的骨架會被合成一批，整批都用第一個實例的 uniform，也就是其他單位會拿到錯的 bounds。要避免就得關掉 enableBatch，或刻意讓每個單位的 define 不同，兩者都等於每個單位一個 draw call。

### 2.2 選定方案（類似原本列出的選項 (2)＋(3)）

- **頂點 z 就是節點 z。** `enableBatch` 時，引擎在 CPU（TS）把頂點換成世界座標，z 等於 `m2·x + m6·y + m14`。單位節點只繞 z 軸旋轉，所以 m2 = m6 = 0，頂點 z 就是節點世界 z。現有的閃白已經在用這一點。
- **打包格式：**
  - packed（23 bit）= `flash(5) | size(2)<<5 | qx(8)<<7 | qy(8)<<15`
  - `z = -(1 + packed/2^23)`
  - 在 [1,2) 區間 float32 的間距剛好是 2^-23，所以從 CPU、經 Float32Array 頂點緩衝、到 GPU highp，全程不失真。
- **相容舊格式：** z ≥ 0 視為舊格式（z 就是閃白強度）。這時漸層關閉，只做全域調色。所以先把 effect 換掉、還沒改 z 的寫法，閃白也照常運作。
- **參考點** 是 bounds 底部中心，量化在 `setReferenceArea()` 給的矩形上，每格是範圍/255。以 1280×720 為例，每格約 5.0 × 2.8 px。
- **高度等級** 是基準高 × 0.75、1、1.33、1.78 四級。寬度用同一倍率。
- **全域季節參數** 仍然用 uniform：一共 7 個 vec4，全場值相同，所以合批不受影響。

### 2.3 代價與限制

- **量化造成的亮度跳動：** 單位移動跨過一格時，整隻的亮度會跳一下。水平方向最大約 2·0.16·5/120 ≈ 1.3%，垂直方向約 2·0.35·2.8/180 ≈ 1.1%，都在肉眼可察覺的邊緣以下。
- **高度只有 4 級：** 實際高度和所在等級不同時，漸層會稍微變淡，或頭頂一小段被夾成平的。
- **前提（和閃白相同）：** 單位節點的祖先 z = 0、scale.z = 1，而且只繞 z 軸旋轉。如果有人把父節點的 z 或 scale.z 改掉，打包資料會亂掉，閃白只是略為偏差。

## 3. 接法（戰場端）

```ts
import { BattleLightingController } from './BattleLightingController';
import { localToWorldBounds, mountedUnitRef, refFromBounds } from '../shared/BattleLightingMath';

const light = BattleLightingController.shared;
light.setReferenceArea(-700, -420, 700, 420);   // overlay 世界座標下單位可能出現的範圍
light.setBaseUnitSize(180, 120);                // 基準單位高、寬（世界 px）
light.load(() => {}, { spinePma: false, atlasPma: false, rimEdge: true });
light.setPreset('autumn', 'dusk');              // 立即套用
light.setPreset('autumn', 'night', 5);          // 5 秒過渡（smoothstep）
// 每幀：light.update(dt);
// 接地影子：light.onShadowStrength(s => groundShadow.opacity = ...);
```

`SpineGeneralOverlay.ts` 要改四個地方（這次**沒有改**，因為這裡無法實機驗證）：

1. **換材質：** `HIT_FLASH_EFFECT_PATH` 改用 `light.load()` 拿到的 `light.material`。設定 `customMaterial` 之後要呼叫 `light.register(skel)`；回收節點時呼叫 `unregister`。順序必須是先設材質、再 register，因為設定 customMaterial 會清空實例快取。
2. **寫 z：** `flashZ()` 改成 `light.unitZ(flash, ref)`。其中 `ref = refFromBounds(localToWorldBounds(localBounds, node.position, node.scale))`，`localBounds` 在骨架載入時用 setup pose 量一次（spine `skeleton.getBounds`）後快取起來，或直接寫在 `UnitSpineConfig`。小隊隊員各自用自己的節點位置算 ref。
3. **騎乘：** 如果騎手和馬是同一副骨架，用整副骨架的 bounds 就好。如果是兩個節點，用 `mountedUnitRef(riderBounds, horseBounds)` 算出同一個 ref，兩個節點寫同一個 z，漸層才會連續。名馬用 `setSkin` 切換，不會動到材質；換馬後如果尺寸不同，重新量一次 bounds。
4. **呼叫 update：** 每幀呼叫 `light.update(dt)`，讓引擎後來才建立的材質實例也能補寫到最新值。

`timeOfDayFromPhase()` 把生活場景日夜系統的 `dawn/day/dusk/night` 轉成這裡的時段（`day` 對應正午）。

## 4. 參數表（uniform ↔ 規格 §2.3）

| uniform | 分量 | 規格名稱 |
|---|---|---|
| `u_ambient` | rgb, a | `u_ambientTint`、`u_brightness` |
| `u_grade` | x, y, z, w | `u_contrast`、`u_saturation`、`u_lightDirX`、`u_lightStrengthH` |
| `u_shade` | x, y, z, w | `u_vertStrength`、`u_shadowStrength`、陰影基準 0.5、陰影片旗標（控制器逐實例寫） |
| `u_rim` | rgb, a | `u_rimColor`、`u_rimStrength` |
| `u_rimTexel` | xy | 亮邊取樣偏移（uv）。`setRimWidth(texels, pageW, pageH)` |
| `u_refGrid` / `u_refSize` | — | 取代 `u_boundsMin`/`u_boundsMax`（見 §2） |

| 宏 | 用途 |
|---|---|
| `SPINE_PMA` | 必須和 `sp.Skeleton.premultipliedAlpha` 一致 |
| `ATLAS_PMA` | 圖集本身已預乘 |
| `USE_RIM_EDGE` | shader 內偵測邊緣畫亮邊 |

16 組預設照規格 §5.3 原表輸入，在 `LIGHTING_PRESETS` 裡。

**計算順序：** 在 straight 空間做：貼圖 × 頂點色 → 漸層 → 環境色 → 亮度 → 對比 → 飽和度 → 夾在 0～1 → 亮邊 → 閃白 → 依 `SPINE_PMA` 決定是否預乘輸出。

**光照倍率：** `light = 1 + gH + gV`，其中：

- `gH = lightDirX · s · 光強度`。s = 2(x − refX)/W，夾在 −1～1。
- `gV = (ry − 0.5) · 2 · 上亮下暗`。ry = (y − refY)/H，夾在 0～1。

## 5. pma 與 multiply 結論

### 5.1 引擎行為

依 3.8.8 原始碼：

| 項目 | 行為 |
|---|---|
| Normal | src = `pma ? ONE : SRC_ALPHA`，dst = `ONE_MINUS_SRC_ALPHA` |
| Additive | src 同上，dst = `ONE` |
| Screen | src 同上，dst = `ONE_MINUS_SRC_COLOR` |
| **Multiply** | **固定 src = `DST_COLOR`、dst = `ONE_MINUS_SRC_ALPHA`，不看 pma 開關** |
| alpha 的混合因子 | 和 color 相同 |
| `premultipliedAlpha = true` 時 | wasm 會把頂點色（light 和 dark）的 rgb 乘上 alpha |

### 5.2 推導

Multiply 的結果是 `out = src.rgb·dst + dst·(1 − a)`。

- 若 src 是 premultiplied（src.rgb = c·a）：`out = dst·(1 − a(1 − c)) ≤ dst`。這是正確的乘色疊加，不會變亮。
- 若 src 是 straight（src.rgb = c）：`out = dst·(1 + c − a)`。當 c > a 時 out > dst，**會變亮**。原型在 straight-alpha 圖集上實測變亮就是這個原因。現行戰場 `premultipliedAlpha = false`，straight 色會直接送進 multiply 的混合因子。

### 5.3 做法

- **陰影片：** 控制器把 multiply 實例（`blendSrc == DST_COLOR`）的 `u_shade.w` 設為 1。shader 遇到這個旗標時一律輸出 premultiplied，而且 alpha 乘上 `shadowStrength/0.5`（夾在 0～2）。這樣 **straight 圖集＋`premultipliedAlpha=false`（現行設定）時陰影片也不會變亮**，不必改圖集或 pma 開關。
- **其他混合模式：** Normal、Additive、Screen 依 `SPINE_PMA` 宏輸出，和引擎選的混合因子一致。四種組合（SPINE_PMA × ATLAS_PMA）都會先還原成 straight 再處理。
- **預熱：** `register()` 會先用 `getMaterialForBlendAndTint` 建好 multiply 實例並寫入旗標，避免陰影片第一次出現時變亮一幀。
- **限制：** 所有 multiply 槽都會被當成陰影片（只吃陰影深淺，不做漸層和調色）。Q 版流程目前只有陰影片使用 multiply。

## 6. 手機成本估計（未實測）

| 項目 | 估計 |
|---|---|
| draw call | 和現行閃白材質相同，所有骨架仍合成一批。multiply 槽本來就會分批 |
| vertex | 每個頂點約多 25 個 ALU（解碼、相對位置）。漸層是線性的，在 vertex 階段算好再內插 |
| fragment | 約多 25 個 ALU，加一個分支（陰影片）。`USE_RIM_EDGE` 再多 **4 次貼圖取樣**（總共 5 次，原本 1 次），是主要成本。低階機建議關掉，改靠烘焙在圖上的亮邊 |
| CPU | 參數不變時 `setProperty` 是 0 次。換參數時約為「骨架數 × 實例數（1～2）× 7」次。過渡期間預設每 1/30 秒寫一次（`minWriteIntervalSec`），例如 60 個單位約 840 次/次。若中階機吃緊，把間隔調大到 1/15 |

## 7. 與規格的出入（建議回填規格，不直接改規格分支）

1. **§2.3「逐實例 u_boundsMin/u_boundsMax」：** 改寫成「單位參考點＋高度等級打包進節點 z」，理由見 §2.1。
2. **§2.4 虛擬碼的水平項方向寫反了：** `h = mix(rel.x, 1-rel.x, step(0, u_lightDirX))` 在 lightDirX < 0 時算出來是 h = rel.x，變成**右邊亮**，和 §2.3「-1＝左亮」相反。實作改為 `gH = lightDirX · s · 強度`，並讓 |lightDirX| 調整斜度，這樣 §5.3 的 -0.3（正午）和 -0.85（黃昏）才有區別。另一個工作 q_shader_preview 的參考 GLSL 照抄了這段 step 寫法，兩邊的水平方向因此相反（見結果檔）。
3. **§2.4 亮邊：** 選用 shader 偵測 alpha 邊緣（4 次取樣），並且在調色之後疊上。已知風險：每個部件的邊緣都會被偵測到，手臂和軀幹之間的內部交界也會出現亮邊，需要實機看效果。
4. **§3.2 和 §3.3：** 陰影片的深淺 = alpha × shadowStrength/0.5，和 multiply 的結論一起寫入（見 §5）。
5. **§6：** 騎乘的合併 bounds 用 `mountedUnitRef`。騎手和馬兩個節點寫同一個 z。

## 8. 桌機 Cocos 驗證步驟（尚未驗證）

**已在 box 上驗證：**

- 27 個單元測試通過。
- headless Chrome（SwiftShader WebGL2）把 32 種宏組合（USE_LOCAL × TWO_COLORED × SPINE_PMA × ATLAS_PMA × USE_RIM_EDGE）展開成 GLSL ES 3.00，全部能編譯和連結。
- 用真正的 vertex shader 解碼 41 組 z，和 TS 的 `decodeUnitZ` 比對，最大誤差 9e-7。
- 控制器以 `@cocos/creator-types` 做嚴格型別檢查，沒有錯誤。

**以下需要在桌機做：**

1. 用 Cocos Creator 3.8.8 打開專案，確認 `spine-battle-lighting.effect` 匯入沒有錯誤，WebGL1、WebGL2、原生三個後端都要能編譯。Cocos 會自己做 GLSL 轉換，這一點 box 上沒辦法驗證。
2. 在 `SpineGeneralOverlay` 照 §3 接上。先只換材質、不改 z，確認閃白和現在一樣。
3. 改成 `unitZ`，打開 profiler 確認 draw call 數和接上前相同（合批沒有拆開）。
4. 趙雲、關羽並排，一個朝左一個朝右，確認兩邊都是左側亮、上方亮（翻面不顛倒）。
5. 16 組預設各切一次，並測一次 5 秒過渡，確認沒有跳色。
6. 騎乘武將換名馬 skin：漸層要連續，材質不變。
7. 有陰影片的骨架：在 `premultipliedAlpha=false` 下確認陰影片是變暗而不是變亮，而且隨 `shadowStrength` 變深或變淺。
8. 亮邊：確認內部交界的亮邊可以接受；不行就關掉 `USE_RIM_EDGE`，或把 `rimStrength` 調低。
9. 中階手機：比較 `USE_RIM_EDGE` 開和關的幀率，並觀察過渡期間 setProperty 的 CPU 成本。
