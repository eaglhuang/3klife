# 資源管理器正式版：接上遊戲與退回

**已接線（本機，1226）**：`ServiceLoader.initialize(hostNode)` 呼叫 `wireResourceHub()`，**預設仍是過渡版**。下面「在哪裡呼叫」起是雲端當時的建議改法，以程式為準。

| 要做什麼 | 怎麼做 |
|---|---|
| 開正式版 | 網址加 `?resourceV2=1`；原生包把 `ResourceFinalBackend.ts` 的 `resourceSwitch.v2` 改 true |
| 強制退回 | 網址加 `?resourceLegacy=1`（蓋過上面兩者） |
| 清閒置 | 已掛：切場景 `sweep()`、記憶體警告 `trimIdle()`（引擎只在 iOS／Android 發） |
| QA 量測 | 網址加 `?resourceStats=1`：數字有變就印 cacheStats／leakReport；主控台 `__resourceQA.baseline()`、`.print()`、`.trim()` |

## 在哪裡呼叫

`assets/scripts/core/managers/ServiceLoader.ts`，三處：

```ts
import { installFinalResourceHub } from "../systems/ResourceFinalBackend";
```

```ts
    public initialize(hostNode?: Node): void {
        // 要放在最前面：LoginScene 先不帶節點初始化過，之後的呼叫會提早返回。
        // 只有帶節點（遊戲場景）才裝，測試不受影響；重複呼叫無害
        if (hostNode && !resourceLegacyFlag()) installFinalResourceHub();
        if (this.initialized) {
```

```ts
/** 網址帶 ?resourceLegacy=1 就退回過渡版資源管理器 */
function resourceLegacyFlag(): boolean {
    try {
        return typeof location !== 'undefined' && new URLSearchParams(location.search).get('resourceLegacy') === '1';
    } catch {
        return false;
    }
}
```

三個限制，改位置前先看：

- **要在第一次 `services().resource.scope()`／`pin()` 之前**。晚了不會報錯、函式照樣回 true，但用的還是過渡版。
- **不能無條件呼叫**。實作開關是整個行程共用的；放在 `getInstance()` 或不檢查 `hostNode`，單元測試裡舊快取那幾條會轉紅（試過，5 紅）。
- 手機／桌機預算由 `sys.isMobile` 決定；要指定就傳 `installFinalResourceHub('mobile')`。

## 一鍵退回

- 網頁與預覽：網址加 `?resourceLegacy=1` 重新整理，不用重新打包。做法同招賢館的 `?recruitLegacy=1`。
- 原生包沒有網址：拿掉那一行 `installFinalResourceHub()` 重新打包。

退回的是**管理器實作**（改用過渡版）。已經改用 scope 的畫面，接口相同、照常運作，不會變回 `resources.load`；要退某個畫面的搬移，`git revert` 那次提交。還沒搬的舊寫法兩版都一樣。

## 建議一起接（非必要）

閒置快取的逾時只在載入、歸還與 `sweep()` 時檢查，沒有計時器。切場景時清一次：

```ts
import { director, Director } from 'cc';
import { finalResourceHub } from "../systems/ResourceFinalBackend";

director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => finalResourceHub()?.sweep());
// 進戰場這類大場景前想整個清掉：finalResourceHub()?.trimIdle();
```

`finalResourceHub()` 在第一次用 scope 之前是 null。這段沒有跑過。

## 怎麼確認接上了

1. 開過天下大地圖後 `finalResourceHub()` 不是 null（null＝沒裝上或裝太晚）。
2. 主控台拿不到這些函式，要暫時在程式裡加兩行。**先開關地圖一次**（之前 hub 還是 null），再拍 `const base = finalResourceHub()!.leakBaseline()`，之後進出地圖一次，`console.log(formatLeakReport(finalResourceHub()!.leakReport({ baseline: base })))` 應為「疑似外洩 0」。`formatLeakReport` 在 `ResourceHubFinal.ts`。
3. 開關地圖 5 次，底圖正常顯示、`cacheStats()` 的使用量不持續上升。

## 呼叫規則（正式版打開後）

- 不要自己 `resources.load` 之後不 `addRef` 就長時間拿著用。同一份資產若有人用 `scope` 借過，閒置區之後清掉它時，你手上那份會跟著被銷毀。要嘛改走 `scope`，要嘛自己 `addRef`、用完 `decRef`。
- 借 texture（含貼圖型 sprite）時，借之前就在引擎裡、引用數是 0 的貼圖（有人直接載了在用）歸零不銷毀；其餘照樣釋放。整目錄借用與貼圖以外的資產沒有這層保護。
- `installFinalResourceHub` 要在任何 `scope`／`pin` 之前；太晚會印一行警告、不生效。

## 上線前還沒驗的

- 真引擎的載入與釋放時序（測試用假引擎）。
- 記憶體預算（手機 128 MB／閒置 32 MB、桌機 512 MB／128 MB）與大小估算沒有量測校正。
- 單一 prefab 仍走常駐快取，歸零不放。
- 舊接口的 `forceRelease` 不看引用數直接銷毀。閒置區裡被銷毀的資產再借會重載，使用中的照樣會壞。
