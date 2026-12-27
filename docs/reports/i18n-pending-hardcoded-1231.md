# 還沒進 v66（76cb31fa8b）的寫死中文翻譯申請

寫死中文補丁裡只剩通行證／轉職一支沒進（其餘的申請檔都已在 v66）。共 36 鍵，本批內同句重複 0 組。申請檔與三語譯文在 `docs/patches/hardcoded-season-job-1231b.patch` 的 `i18n-requests/`，這裡不另開第二份，免得同一鍵被申請兩次。
「玩家看得到」＝畫面程式會顯示（讀碼，未實機）；通行證目前是試玩性質。

| 鍵 | zh-TW 原句 | 用在哪 | 玩家看得到 | 主翻譯檔同字 |
|---|---|---|---|---|
| `ui.jobchange.btn.buy_order` | 購買轉職令（靈玉 {0}） | 轉職：job_change | 是 | — |
| `ui.jobchange.btn.scholar` | 追加文官 | 轉職：job_change | 是 | — |
| `ui.jobchange.btn.warrior` | 追加武官 | 轉職：job_change | 是 | — |
| `ui.jobchange.info` | {0} 歲　主職：{1} | 轉職：job_change | 是 | — |
| `ui.jobchange.notice.added` | {0} 已追加副職：{1} | 轉職：job_change | 是 | — |
| `ui.jobchange.notice.bought` | 已購入轉職令 ×1 | 轉職：job_change | 是 | — |
| `ui.jobchange.notice.buy_failed` | 購買失敗，請稍後再試 | 轉職：job_change | 是 | — |
| `ui.jobchange.notice.gems_short` | 靈玉不足，無法購買轉職令 | 轉職：job_change | 是 | — |
| `ui.jobchange.notice.no_general` | 找不到武將或缺少主職資料，無法轉職 | 轉職：job_change | 是 | — |
| `ui.jobchange.orders` | 轉職令 ×{0} | 轉職：job_change | 是 | — |
| `ui.jobchange.picked` | ✓ {0} | 轉職：job_change | 是 | — |
| `ui.jobchange.sub_info` | {0}能力 {1} | 轉職：job_change | 是 | — |
| `ui.pass.btn.claim` | 一鍵領取 | 季度通行證：season_pass | 是 | — |
| `ui.pass.btn.mock_level` | 試玩升 1 級 | 季度通行證：season_pass | 是 | — |
| `ui.pass.btn.mock_premium` | 試玩解鎖黃金戰令 | 季度通行證：season_pass | 是 | — |
| `ui.pass.btn.mock_premium_on` | 黃金戰令已解鎖 | 季度通行證：season_pass | 是 | — |
| `ui.pass.btn.next` | 下一級 | 季度通行證：season_pass | 是 | — |
| `ui.pass.btn.prev` | 上一級 | 季度通行證：season_pass | 是 | — |
| `ui.pass.level` | 目前 {0} 級 / {1} 級　軍功 {2} | 季度通行證：season_pass | 是 | — |
| `ui.pass.level.next` | （再 {0} 升級） | 季度通行證：season_pass | 是 | — |
| `ui.pass.mock_note` | 軍功任務與戰令購買尚未開放；以下兩個按鈕為試玩體驗用，不會扣款 | 季度通行證：season_pass | 是 | — |
| `ui.pass.premium.off` | 未解鎖黃金戰令 | 季度通行證：season_pass | 是 | — |
| `ui.pass.premium.on` | 已解鎖黃金戰令 | 季度通行證：season_pass | 是 | — |
| `ui.pass.reward.not_open` | （獎勵內容尚未開放發放） | 季度通行證：season_pass | 是 | — |
| `ui.pass.row` | {0}：{1}{2}　{3} | 季度通行證：season_pass | 是 | — |
| `ui.pass.status.claimable` | 可領取 | 季度通行證：season_pass | 是 | — |
| `ui.pass.status.claimed` | 已領取 | 季度通行證：season_pass | 是 | — |
| `ui.pass.status.locked` | 未達等級 | 季度通行證：season_pass | 是 | — |
| `ui.pass.status.need_premium` | 需黃金戰令 | 季度通行證：season_pass | 是 | — |
| `ui.pass.tier.milestone` | ・里程碑 | 季度通行證：season_pass | 是 | — |
| `ui.pass.tier.title` | 第 {0} 級 | 季度通行證：season_pass | 是 | ui.governor.ux.level |
| `ui.pass.title` | 季度通行證 | 季度通行證：season_pass | 是 | — |
| `ui.pass.toast.claimed` | 通行證：領取 {0} 項獎勵 | 季度通行證：season_pass | 是 | — |
| `ui.pass.toast.none` | 沒有可領取的獎勵 | 季度通行證：season_pass | 是 | — |
| `ui.pass.track.free` | 白銀 | 季度通行證：season_pass | 是 | — |
| `ui.pass.track.premium` | 黃金 | 季度通行證：season_pass | 是 | UI_SHOP_TAB_GOLD、ui.hallMission.report.res.gold |

## 附：不屬於寫死中文、但鍵也還不在 v66 的補丁（未併入，僅供排程）
- life-duo100.patch：400 鍵
- wording-1229b.patch：25 鍵
- district-residents-wip-1228b.patch：18 鍵
- war-warning-1228b.patch：7 鍵
- instructor-rates-page-1228a.patch：3 鍵
- ami-letter-bag-1228b.patch：3 鍵
- battle-time-warning.patch：2 鍵
- season-story-events-1228a.patch：1 鍵
- offer-shop-entry-PENDING.patch：1 鍵
- winter-raid-1228b.patch：1 鍵
- first-year-guide-1228b.patch：1 鍵
