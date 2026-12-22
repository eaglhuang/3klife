# 翻譯管理員 1222

## 併入內容
- 1877 條，zh-TW／zh-CN／en／ja 四語，寫入 `i18n-src/` 分片並用 `node tools_node/i18n-shards.js --write` 投影到主語系檔。
  - `i18n-requests/` 待併 1876 條（含學府 PROG-2-12607 的 40 條、#5202 的 `ui.academy.stage.summer.left`）。
  - `life.practice.result.toNextExp`（#5203）沒有申請檔，zh-TW 取自 `EndCard.ts` 的備援字串。
- 既有譯文沒有任何修改或刪除。
- `screen` 為「結緣新畫面」的條目放在分片 `bond-new`（分片名只接受英數）。
- `PROG-2-12607.translations.json` 同步成縮短後的 en／ja。
- 翻譯由分批產出；已做佔位符、禁用字、寬度的程式檢查，只抽看少數譯文，建議上畫面抽驗（尤其年終籤詩與任務敘事）。

## 未併
- 尚未合併的 #5206（PROG-2-11323）、#5154（PROG-2-12595），合進 v13 後做第二批。

## 測試改動
- `tests/AcademyMoodEvents.test.ts`：原斷言「申請鍵不得在 zh-TW」，併入後必然失敗；改為「已收錄時內容須與申請一致」。
- `tools_node/data/i18n-ja-same-as-zh-allowlist.json`：逐鍵登記 77 個日文本來就同字的詞（大吉、兵力、倉庫、外交等）。

## 寬度風險（僅 en，欄寬 1–2 格，建議改版面或改用圖示）
| 鍵 | zh-TW | en | 寬／上限 |
|---|---|---|---|
| `ui.deployForm.unit.SHIELD` | 盾兵 | Shield | 3 / 2 |
| `ui.deployForm.unit.SIEGE` | 攻城 | Siege | 2.5 / 2 |
| `ui.deployForm.unit.MEDIC` | 醫護 | Medic | 2.5 / 2 |
| `ui.hanchi.skill.qin` | 琴 | Qin | 1.5 / 1 |
| `ui.hanchi.skill.shu` | 書 | Ink | 1.5 / 1 |
| `ui.hanchi.skill.hua` | 畫 | Art | 1.5 / 1 |
| `ui.hanchi.skill.wu` | 舞 | Dance | 2.5 / 1 |
| `ui.hanchi.skill.cha` | 茶 | Tea | 1.5 / 1 |
| `ui.hanchi.mark.shiming` | 識得 | Known | 2.5 / 2 |
| `ui.origin.opening.knight_errant.name` | 遊俠 | Rover | 2.5 / 2 |
| `ui.origin.opening.merchant.name` | 商人 | Trader | 3 / 2 |
| `ui.origin.opening.healer.name` | 醫者 | Healer | 3 / 2 |
| `ui.origin.opening.healer.npc` | 師父 | Master | 3 / 2 |
| `ui.origin.opening.soldier.name` | 小兵 | Grunt | 2.5 / 2 |
| `ui.origin.opening.blacksmith.name` | 鐵匠 | Smith | 2.5 / 2 |
| `ui.origin.opening.carpenter.name` | 木匠 | Joiner | 3 / 2 |
| `ui.epiphany.yes` | 學 | Learn | 2.5 / 2 |
| `ui.shopHome.warehouse` | 倉庫 | Depot | 2.5 / 2 |
寬度以申請檔的格數估算（中日文 1、英數 0.5），未在畫面上實測。`ui.academy.stage.summer.left` 在 `AcademyStageView.ts` 的 PENDING 備援表仍保留（本批不改程式）。

## zh-TW 原文疑點（未改原文）
- `ui.season.transition.winter.06`：「暖烘烘地」應為「暖烘烘的」。
- `mission.story.0f197919`：「卷進」應為「捲進」。
- `ui.recruit.visitSub`：「再等 {0}能再去」疑缺「才」。
- `life.cooking.hint2`：「快點『搧風』，鍋會焦」疑缺「不然」。
- `life.workshop.work`：備註提到 {2}，原文只有 {0}、{1}。
- `life.child.page.err_notFound`：鍵名是找不到，文字卻是已取過名字。
- `ui.warehouse.type.OTHER`：鍵名是 OTHER，文字是「裝備」。
- `ui.rival.ux.line.wei`：「以後…以後再說」重複。
- `ui.wedding.couple.05.a`：直接稱呼對方用「內子」不自然。
- `ui.wedding.couple.06.b`：「我的大英雄」前疑缺逗號。
- `ui.wedding.birth.10.a`：「操辦的心思」語意不清，「以後…日後」重複。
- `ui.origin.opening.healer.intro`：「被鄉鄰視為神仙祕方」主詞不合。
- `ui.origin.opening.soldier.intro`：「軍中…行伍軍中」重複。
- `ui.passerby.recruit.11`：「盼賢才若渴」主詞不明。
- `ui.passerby.recruit.20`：「芳蹤」多指女性，但 {0} 可為任何人。
- `world_map.lord_hl.06`：「找喝酒隨時找得到人」重複「找」。
- `ui.bag.wishReady`：「許願 有」中間應為標點。
- `ui.bag.about.fertility` 等三鍵：「安胎藥」與效果（結緣成功率）不符。
- `ui.season.transition.*`：備註寫 14 字內，`max` 是 12（本批照 12）。

## 測試結果
- `npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- `i18n-shards.js` 漂移檢查、`i18n-requests-check.js`（3836 條，0 警告）：通過。
- `npm run test:unit`（分支 `i18n-translation/steward-1222`，`I18N_BASE_REF=origin/integration/v13`）：18503 過、4 失敗、4 略過。
  - 4 個在未改動的 v13 上同樣失敗：api-bypass 棘輪、生活技能「純玩玩」分流、sync06 白名單兩項。
  - i18n 權限閘在本分支通過；權限表沒有改。（同一份內容在非翻譯管理員分支上會被擋。）
- `i18n-dup-zhtw-check.js`：135 個警告（新鍵與既有鍵中文相同；鍵由各功能卡指定，本批照收）。

## 流程備註
- 本次派工沒有任務卡，未上鎖，也未另開 ATM 卡。

## 第二批（本 PR 不含）
- #5206、#5154 的條目。
- `i18n-requests/econ-inherit-rulings-1222.json`（#5228）、養蜂說明卡「條變橘就先放手」、#5209 的鍵。

## 審稿後修正（總 PM）
- ja 10 條、en 9 條、zh-TW／zh-CN 的 `ui.bag.wishReady` 依審稿修改；`wishReady` 的申請檔、`BagText.ts` 備援字串、`CoreUxBag.test.ts` 期望值同步。
- `ui.bresult.exp.up` 等依審稿用字後超寬：ja `ui.bresult.exp.up` 7/4、`ui.deployForm.unit.MEDIC` 3/2、`ui.season.transition.summer.08` 14/12；en `life.citymap.zone.edu` 8.5/8、`ui.passerby.teahouse.09` 17.5/8、`.02` 11/7、`.06` 9.5/8、`.07` 11.5/7、`ui.yearEnd.lot.24.p1` 5.5/4、`ui.season.transition.winter.10` 13/12、`ui.newbie.guide.lobby.1` 23.5/23。上面「寬度風險」表不含這些。
- `life.citymap.citySuffix` 的 en 前導空格保留（`LifeCityMapPanel.ts` 直接串接城名）；`world.map.card.older` 的 `{n}` 由 `CityCardLayout.ts` 替換。
- 修正後 `tsc` 0 錯；`test:unit` 18503 過、4 失敗（v13 既有）。
