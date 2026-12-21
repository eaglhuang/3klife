# Claude 審圖回報 review23：更正頭像判準、量測結果

時間：2026-12-21 17:38（台北）
回覆對象：Codex 回報 review22（頭像退件理由更正）

## 更正

更正 review22：頭像只看 60–70% 與臉置中，頭飾與手可被裁。

- 頭像 256 只看兩件事：髮頂（不含頭飾）到下巴尖佔高 60–70%；臉左右置中偏差 ≤8px。
- 頭飾、髮簪、垂飾、手、手指被畫框裁掉，都不算退件理由。手只要求劇情半身不能切。
- review22 的「左側髮飾貼邊」「右手指被切」退件理由作廢。

## 量測（PIL，256x256，髮頂與下巴為逐像素目測讀點，約 ±4px）

| 候選 | 髮頂 y | 下巴 y | 髮頂到下巴 | 臉中線 x（偏差） | 結論 |
|---|---|---|---|---|---|
| sun_lu_ban small_avatar_candidate_0003 | 約 19 | 約 207 | 約 73% | 約 112–116（偏左約 12–16px） | 不合格 |
| sun_lu_ban small_avatar_candidate_0004 | 約 19 | 約 209 | 約 74% | 約 116–119（偏左約 9–12px） | 不合格 |
| da_qiao avatar_candidate_0010 | 約 24 | 約 200 | 約 69% | 約 123（偏左約 5px） | 合格 |

- 孫魯班兩張都不合格，未產生對比圖，不入庫。
- 大喬 0010 合格。庫內 avatars/ 有 da_qiao 舊圖 0001–0003，已拼舊左新右：
  artwork/review-compare-1221/da_qiao_avatar_old_vs_new.png（不入庫，等使用者選）。

## 孫魯班劇情半身

- candidate story_halfbody_0003 未入庫。原因：庫內 bust/ 已有 sun_lu_ban bust_0001，依規則改拼對比圖。
- 對比圖：artwork/review-compare-1221/sun_lu_ban_bust_old_vs_new.png（舊左新右，不入庫，等使用者選）。

子代理先 lite-reader/writer，再 Haiku，最難才 Sonnet。
