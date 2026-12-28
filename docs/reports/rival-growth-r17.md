# 讓玩家感覺到有人在坐大＋群雄反霸草稿可接（基於 cloud/v66-r17 54cee8098a）

`rival-growth-r17.patch`：直接套在 `origin/cloud/v66-r17`（`git apply --index --binary`）。
含：兩份草稿（coalition-war、era-and-siege）、rival-growth 1～4、天下大事、era-rescue 可接版。city-tribute、rumor-lapsed、false-intel 新底已有。

## 這次新增（`?rivalGrowth=1`，不存檔）
- 季報：某家占城跨過 25／40／50／60%（一次跨多格只報最高）寫誰、幾成、離你最近的城（沿道路步數）。
- 季報＋彈窗：占 25% 以上的最大諸侯剛和你接壤時「下一個可能就是你」，按鈕「去打探・結盟」開外交頁（結盟、打探都在那頁；打探另需 `?intelForecast=1`）。
- 季報：「X 被 Y 所滅」。既有滅國通知（提示＋天下消息「X 已覆滅」）不動，季報本來沒有這行；君主出缺而滅的沒有兇手，不寫。
- 限制：不存檔，所以占比掉下門檻後再爬上來會再報一次。

## 群雄反霸草稿：可接、未接
- `core/systems/EraRescue.ts` 唯一入口 `eraRescueStep(state, exiles, random)`，諸侯結算後呼叫一次；`reviveNations` 寫回復起勢力；`eraRescueLines` 出季報文字。
- 洗牌補齊：撤掉進行中的仗、諸侯停戰 4 季、守軍重排、霸主兵按比例減、復起勢力給兵糧。反霸補齊：成員結盟（只通知一次）。
- 接線點：`core/world/WorldLordSeason.ts` 的 `runLordSeason(...)` 之後、`withLords` 之前。
- **要裁**：反霸門檻 60%，坐大上限 65%，空間很窄；90% 洗牌在坐大開著時碰不到（只剩「丟到一城滿 4 季」會觸發）。投靠的流亡武將只回傳人選，沿用招攬要另接。

## 測試
RivalGrowth 12、EraRescue 5 與相關套件綠；型別 TS2304/2552 = 0。
開關全關 40 局 40 季逐季雜湊與純 r17 相同；全開 1600 季 0 錯 0 重置。
全套沒跑；彈窗沒實看（和失守彈窗同季會疊在一起）。
