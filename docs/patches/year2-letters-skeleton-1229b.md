# 第二年劇情信接線骨架（1229b）

基底 origin/cloud/stack-1229-a。文字未進遊戲，旗標預設關。

## 掛點
- `assets/scripts/ui/core/AcademyFlowController.ts`
  - `:278` 相依 `letters?: AcademyLetterDesk`
  - `:1685` `_refreshSession` 開頭排入（一般停點）；`:1483` 夏訓事件窗收起、`:2483` 進度評量收起後再排
  - `:2487` `_letterStopTurn`（可送條件：idle／interrupt、沒有其他面板、未結業）；`:2502` `_deliverLetter`（體力寫進修業紀錄並整份落盤）
  - `:708` 離開學府時收掉信窗（不算看過）
- `assets/scripts/ui/scenes/LobbyScene.ts:2741` 接上 `Year2LetterDesk`
- 新檔 `assets/scripts/ui/scenes/lobby/Year2LetterDesk.ts`（讀信、回信、記錄、發獎；沿用 EventModalView）
- 新檔 `assets/scripts/core/systems/Year2Letters.ts`
- `assets/resources/data/story-config.json`：8 筆 `YEAR2_LETTER_<id>_<a|b>` 看過紀錄
- shared/、localserver/、core/systems/nurture、GameSession、主翻譯檔、RuleVersion、存檔結構、學府四類檔：未改

## 怎麼打開（句子核准後）
1. 下列鍵四語進翻譯表。
2. `assets/resources/data/year2-letters.json` 的 `enabled` 改 `true`。
3. 同步改 `tests/Year2Letters.test.ts` 第一案的「預設關」斷言。

任一句缺翻譯，該封整封不出、不記、不發。

## 鍵清單
`<id>` = spring、summer、autumn、winter：
- `ui.year2_letter.<id>.title`、`.body`、`.reply_a`、`.reply_b`、`.ami_a`、`.ami_b`
- 冬信另加 `ui.year2_letter.winter.body_child`（`{0}`＝孩子名）、`.body_child_f`（女孩版，可不給，沿用 body_child）

介面字沿用既有鍵，沒有開 i18n-requests（檢查器指出「回信」已存在）：
- `season_show.action.reply`（回信；四語已有）
- `ui.season_digest.btn_ack`（知道了）

## 獎勵欄位（year2-letters.json）
| id | turn | friendshipIds | friendship | energy | childFavor |
|---|---|---|---|---|---|
| spring | 2 | npc_02 阿米、npc_01 陳伯 | 8 | 0 | 0 |
| summer | 11 | npc_09 許婆、npc_14 羅藥師 | 8 | 20 | 0 |
| autumn | 20 | npc_02、npc_04 周、npc_05 宋、npc_22 鄭 | 8 | 0 | 0 |
| winter | 29 | npc_01、npc_09、npc_10 何、npc_16 梁、npc_02 | 6 | 20 | 3 |

兩個選項獎勵相同。`childBody: true`（冬）＝有在世的託付孩子時用孩子版本文。

## 要知道的事
- 街坊代號吃得到友誼值並隨存檔保存（測試有存讀檔）；但目前沒有畫面顯示街坊交情。大街若之後把街坊做成角色，`realGeneralKeyOf` 會把 `npc_01` 轉成 `npc-01`，屆時要對應。
- 夏信照設計表只加許婆、羅藥師；寄件的林嫂不加。
- 每個存檔各收一次（第二個孩子入學不重送）。
- 未做：「街坊來信匣」重看舊信、獎勵提示字、實機畫面驗收（含阿米頭像與長本文排版）。
