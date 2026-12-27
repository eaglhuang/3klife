# 託付孩子旁聽回來：季劇情卡（六張）程式骨架，預設不觸發

分支基底：origin/cloud/stack-1229-a（detached worktree，未 push）。

## 掛載點（檔:行）
- `assets/scripts/core/managers/GameSession.ts:186` 讀 `child-audit-story.json`
- `assets/scripts/core/managers/GameSession.ts:1367-1370` 資料表欄位與 `setChildAuditStory()`（測試注入用）
- `assets/scripts/core/managers/GameSession.ts:1373-1386` `pendingSeasonStories()`：沒有沒看過的別張卡才補旁聽卡；看過的旁聽卡不再出
- `assets/scripts/core/systems/ChildAuditStory.ts` 純邏輯：驗證、`pickChildAuditStory()`（年季、名冊實際年齡 13 ≤ age < 15、孩子 id 來自 `FIRST_YEAR_ENTRUSTED_CHILD`）
- `assets/resources/data/child-audit-story.json` 總開關 `enabled`（預設 `false`）與六列時間表（7-2、7-3、7-4、8-1、8-2、8-3）
- `assets/resources/data/story-config.json` 六列看過紀錄劇本 `SEASON_STORY_audit_child_1..6`（沿用 story.trigger → storyMeta.seen，不加存檔欄位）
- 卡面沿用 `ui/core/SeasonStoryCardModel.ts` 與 `LobbyEventModals.story()`，未改；沒有譯文時整張不出。

## 怎麼打開（不動預設）
把 `assets/resources/data/child-audit-story.json` 的 `"enabled"` 改成 `true`。
需要名冊有 `child_first_year_entrusted`，且其 `age` 在 13 到未滿 15 之間。

## 翻譯鍵（需另外給譯文，本次未寫中文）
`ui.season_story.audit.1..6.title` / `.body`（body 內兩段：旁白、孩子說；`{0}`＝孩子名字）。
主翻譯檔（`assets/resources/i18n/*.json`）未改；沒有譯文時卡不出。

## 測試
`tests/SeasonStoryChildAudit.test.ts`（8 項）：資料檔與看過劇本、旗標關著整段不出不寫紀錄、旗標開著六張照時間出、
年齡邊界（12.99／15 不出，13 與 14.99 出）與沒孩子不出、同季別張讓位、看過不重播（含讀檔）、卡面與小關。
