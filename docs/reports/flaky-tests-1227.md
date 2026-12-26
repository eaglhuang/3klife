# 會時好時壞的測試盤點（1227）

底版 `cloud/stack-1227-a` 68ad79705c。修正只動測試檔：`docs/patches/flaky-tests-1227.patch`。

## 做法
整套測試分 4 片跑，跑之前把 `Math.random`、`Date` 換掉，看誰會紅（腳本在本文末）：
`zero`（亂數恆 0）、`one`（恆 0.999999）、`seed:1～3`、`eoy`（跨年前 2 秒）、`midnight`（台北午夜前 2 秒）、`slow`（每讀一次時間多 700 毫秒，模擬慢機器）。

## 找到的（已修）
| 測試 | 何時紅 | 原因 | 修法 |
|---|---|---|---|
| AcademyCourseCard1226「開始與修習連點只送一次」 | 慢機器 | 連點間隔看 `Date.now` | 測試內時間停住 |
| BattleUltimateTap「剛換招或正在拖動時不施放」 | 慢機器 | 同上 | 同上 |
| SfxGate「同名 50ms 內不重複」 | 慢機器 | 50ms 冷卻看 `Date.now` | 同上 |
| CrossSystemSeasonChainE2E「中途存檔重開再續玩」 | 兩條路線跨秒 | 互動紀錄存牆上秒數（`GameSession._noteLordBond` 的 `atSec`），快照比對就不一致 | 同上 |
| CrossSystemIntegration「續玩後亂數游標延續」 | 兩邊跨秒 | 同上 | 同上 |
| SkillBannerTacticVfxReuse 三題 | 分片跑或順序改變 | `LifeHowToCardListener` 把原本沒有的 `Node.prototype.destroy` 還原成 `undefined`，後面的測試補不上假成員 | 沒有就刪掉，不設 undefined |

## 只在極端值下紅，沒改
- BattleEarlySettle「勝利獎勵…再戰是新的一場」：只在亂數固定時紅（兩場抽到同一個種子；`newBattleRewardSeed` 實際相撞機率約 1/43 億）。

## 直接用到亂數或時間、但各種模式都綠
`tests/` 裡有 12 個檔寫到 `Math.random`、33 個檔寫到 `Date.now`／`new Date()`（共 3114 個測試檔）。除上表外，上述 8 種模式下沒有紅。多數 `Math.random` 只是出現在「原始碼不可使用」的檢查字串。

## 修後結果
tsc 0；正常跑全測全綠；分片 `none`、`slow` 全綠；`zero` 只剩上面那 1 題。`one`、`seed`、`eoy`、`midnight` 是修之前跑的（當時除上表與那 1 題外沒有紅）。

## 沒涵蓋
- `performance.now`、`setTimeout` 先後順序、非同步競態沒有擾動，這類不穩定不在本次範圍。
- 間接用到亂數的程式只能靠上面幾組值碰出來，不能保證找完。

## 重跑用的腳本（`node -r` 載入，`FLAKY=模式`）
```js
// FLAKY=zero|one|seed:N|eoy|midnight|slow：把亂數與時間換成極端值，找出靠運氣通過的測試
const mode = process.env.FLAKY || '';
if (mode === 'zero') Math.random = () => 0;
else if (mode === 'one') Math.random = () => 0.999999;
else if (mode.startsWith('seed:')) {
  let a = Number(mode.slice(5)) * 2654435761 >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
} else if (mode === 'eoy' || mode === 'midnight' || mode === 'slow') {
  const Real = Date;
  // eoy：跨年前 2 秒；midnight：台北午夜前 2 秒；slow：每次讀時間多走 700 毫秒（慢機器）
  let skew = mode === 'slow' ? 0 : (mode === 'eoy' ? Real.UTC(2026, 11, 31, 15, 59, 58) : Real.UTC(2027, 0, 10, 15, 59, 58)) - Real.now();
  const now = () => { if (mode === 'slow') skew += 700; return Real.now() + skew; };
  global.Date = class extends Real {
    constructor(...args) { if (args.length === 0) super(now()); else super(...args); }
    static now() { return now(); }
  };
}
```
