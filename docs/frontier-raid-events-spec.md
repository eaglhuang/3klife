# 邊疆部族季末事件（顯示用）規格

卡：PROG-2-12335。範圍：世界地圖的季末演出與季末小報。接在 docs/season-turn-world-show.md §14（部族晃動）之後。

## 1. 裁決（總 PM 12/16）
- 部族事件**只用於演出與季末小報**，不改城池歸屬、兵力、資源、勝負，也不進存檔格式。
- 影響勝負或存檔的想法一律不做，只寫進「§6 留給總 PM」。
- 數值全放 `data/frontier-raids.provisional.json`；文字走 i18n 申請檔。

## 2. 每季產生規則
純邏輯 `FrontierRaidEvents.generateFrontierRaids`，輸入季序、種子、城列表、本季強度（SeasonEventGenerator 的 strength）、城歸屬；輸出 0～1 起 `GradedEvent`（kind=`raid`）。
1. 本季機率 p = `pBase` × `seasonMult[季%4]`（春夏低、秋冬高）。全年期望約 2.5 起（預設 pBase 0.625、倍率 0.5／0.4／1.4／1.7）。
2. 亂數只用「季＋種子＋專用鹽值」，與攻城／結盟的亂數互不干擾，同輸入同結果。
3. 選部族：各部族有鄰近州清單（JSON）；部族的候選城＝鄰近州內、有勢力持有、且不是部族自家城的城。權重＝1／該城持有者強度，守軍弱的優先。
4. 勝負（只影響畫面）：持有者強度 ≥ `repelStrength` 時部族被擊退（`outcome:'lose'`，站在部族這方），否則劫掠得手（`outcome:'win'`）。
5. 第一年保底：第 0～3 季若尚未有部族事件，**秋季（q=2）必出一起**（機率視為 1，仍照 3、4 選城選部族），確保玩家第一年至少看到一次。
6. 不蓋過大事：分級 B、`magnitude` 取 `magnitude`（預設 0.15，遠低於戰事）；季末演出與小報依分級＋量級排序，S／A 與大量級事件一定在前。同季總事件已超過 `yieldWhenEventsAtLeast` 時不再補部族事件（保底季除外）。
7. 事件欄位：`id=frontier:<季>:raid`、`cityId`＝被劫的城、`actorIds`＝[部族 id, 持有者勢力 id]、`subjectIds`＝[部族 id]、`isPublic:true`。

## 3. 掛接
- `createSeasonCycle(opts.frontier?)`：有給才在每季 `generateSeasonEvents` 之後追加部族事件；沒給行為與現在完全相同。
- `SeasonCycleMount` 載入 `data/frontier-raids.provisional` 傳入。
- 部族事件不進 `state`（不影響下一季的歸屬、冷卻、同盟）。

## 4. 畫面（三態肉眼可分）
| 狀態 | 剪影 | 標記 |
|---|---|---|
| 無事 | 1.5 倍大小、輕微晃動 | 無 |
| 涉事 | 走向邊城並停住、到位亮一下 | 紅色警示旗＋塵土點 |
| 被擊退 | 變淡（0.45）、**向地圖外退走**約 `retreatPx`（44px，退走花 `retreatSec`＝2.2 秒；貼邊部族整體先往內縮 `edgeInsetPx`＝44px，退走才不會被地圖框切掉） | 灰色下箭頭 |
- 參數（`frontier-sway.provisional.json`）：`iconScale`、`retreatPx`、`markScale`（1.6）、`retreatSec`、`edgeInsetPx`。

## 5. 文字
- 資訊卡近況沿用 `world.frontier.recent.*`（已有）；小報沿用 `season_show.kind.raid`（外族劫掠）。本卡**沒有新增文字**，所以不需要新的 i18n 申請檔；日後要加（例如小報專用句）走 `i18n-requests/<卡號>.json`。
- 實測（同種子 40 組、6 年）：全年平均約 2.3 起；`yieldWhenEventsAtLeast` 設 4 會被一般換季擠掉一半，所以預設 7。

## 6. 留給總 PM（本卡不做）
- 部族事件實際扣兵、掠糧、改城歸屬；部族被擊退後給守將獎勵或名聲。
- 部族事件寫入存檔／歷史年表。
- 部族與「linkedNations」勢力聯動（例如匈奴與并州）。
