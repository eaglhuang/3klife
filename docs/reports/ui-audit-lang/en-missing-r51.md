# r51 英文版（?lang=en）仍露出中文或鍵名清單

- 基準：r51，SHA b7e8e6c1d1681871a381257d0653656131b1d853
- 範圍：ui-audit-lang 題 01～12 所指頁面（12 份 md 內文字與 ui-audit-en/txt 文字證據）
- 英文譯文來源：
  - 主檔：assets/resources/i18n/en.json
  - 分片：assets/resources/i18n/parts/*.en.json、i18n-src/*.en.json
  - 中文對照：assets/resources/i18n/zh-TW.json、parts/*.zh-TW.json、i18n-src/*.zh-TW.json
- 版面字串來源：assets/resources/ui-spec/layouts/*.json（多處為寫死中文，見最後一節）
- 判斷方式：
  - 「有譯文」＝找到對應的 zh-TW 鍵，且 en 同鍵有英文值。
  - 「部分」＝只找到單位名、道具名等相近鍵，整句沒有對應。
  - 「缺」＝zh-TW 與 en 皆無完整對應鍵。
- 注意：「有譯文」不等於畫面會顯示英文。多數大廳與子選單字串寫死在 ui-spec layouts，見最後一節。

## 一、字串對照表

| 字串（中文原文） | 頁面 | 是否已有英文譯文（鍵名＋英文值，或「缺」） | 備註 |
|---|---|---|---|
| 出征 | 01 大廳底欄；12 出征子選單標題 | 有：ui.hall.btn.expedition = Sortie | layouts 內 11 處寫死中文 |
| 武將 | 01 大廳底欄；07 武將子選單標題 | 有：ui.hall.btn.generals = Generals | layouts 內 21 處寫死中文 |
| 內政 | 01 大廳底欄 | 有：ui.hall.btn.domestic = Domestic | layouts 內 5 處寫死中文 |
| 培育 | 01 大廳底欄；11 培育 | 有：lobby.city.cat.nurture = Nurture | 點「培育」開武將子選單，見題 11 |
| 商城 | 01 大廳底欄；04 商城子選單 | 有：ui.lobby.shop = Shop | 子選單標題同鍵 |
| 推進一季 | 01 大廳右下主按鈕；02 教學 | 有：lobby.season.hud.advance = Advance | layouts/lobby-hall-screen.json 第 982 行寫死中文 |
| 祭 | 01 大廳左側圖示字 | 缺 | 圖示字，無鍵，layouts 無此字 |
| 圖 | 01 大廳左側圖示字 | 缺 | 同上 |
| 金 | 01 大廳資源列 | 有：ui.resource.gold = Gold | 資源列 |
| 銀兩 | 01 大廳資源列 | 有：ui.resource.silver = Silver | 資源列 |
| 靈玉 | 01 大廳資源列；08 許願 | 有：ui.season_wrap.money.gems = Gems | 亦見 UI_SHOP_TAB_GEM = Gems |
| 糧草 | 01 大廳資源列 | 有：ui.resource.grain = Grain | 資源列 |
| 兵 | 01 大廳資源列 | 有：ui.season_wrap.money.troops = Troops | 資源列 |
| 人口 | 01 大廳資源列 | 有：ui.governor.ux.population = Population | 資源列 |
| 民心 | 01 大廳資源列 | 有：ui.governor.ux.morale = Morale | 資源列 |
| 守軍 | 01 大廳資源列 | 有：world.map.card.garrison = Troops | 資源列 |
| 天下 | 01 大廳資源列 | 有：ui.season_wrap.section.world = Realm | 資源列 |
| 同盟 | 01 大廳資源列 | 缺 | 無完整標籤鍵，僅見句子 |
| 敵對 | 01 大廳資源列 | 有：ui.rival.ux.tier.hostile = Hostile | 資源列 |
| 交戰 | 01 大廳資源列 | 有：season_show.parade.sum.war = War | 資源列 |
| 施工中 | 01 內政面板 | 有：life.scene.underConstruction = Soon | 內政面板 |
| 關閉 | 01 出征卡組面板；08 許願 | 有：ui.close = Close | layouts 內 47 處寫死中文 |
| 手動已選 0/4 | 01 出征卡組面板 | 有：lobby.deck.select.title = Manual 0/4 picked | layouts/lobby-deck-select-main.json 寫死 |
| 可選卡：點選加入或移除／未選卡時使用預設卡組 | 01 出征卡組面板 | 有：lobby.deck.select.hint = Tap cards to add or remove. / Default deck if none picked | layouts 寫死中文 |
| ＋ 虎豹騎（重騎兵） | 01 出征卡組面板 | 部分：battle.tally_card.name.tiger-tally-cavalry-shock = Tiger Cavalry | 只有單位名，無「（重騎兵）」括號說明，待確認 |
| ＋ 陷陣營（重步兵） | 01 出征卡組面板 | 部分：battle.tally_card.name.tiger-tally-infantry-wall = Breach Corps | 同上 |
| ＋ 大戟士（防禦盾兵） | 01 出征卡組面板 | 部分：battle.tally_card.name.tiger-tally-shield-line = Halberdiers | 同上 |
| ＋ 連弩手（遠程弓兵） | 01 出征卡組面板 | 部分：battle.tally_card.name.tiger-tally-archer-volley = Crossbowmen | 同上 |
| 出戰主將：（不可出戰）／出戰主將：預設 | 01 出征編制面板 | 缺 | sortie.emptyHint 僅為句子，不適用；layouts/lobby-lead-select-main.json 寫死 |
| 出征編制（參謀／後勤） | 01 出征編制面板 | 部分：sortie.title = Sortie Setup | 只有標題，「（參謀／後勤）」括號無鍵 |
| 到公會打工，或到店裡按「免費練習」練一次 | 01 大廳 Next 引導句（1280 為英文前綴接中文；390 為純中文） | 缺 | 字面值在 assets/scripts/core/systems/FirstYearGoals.ts，zh-TW 無對應鍵 |
| 點「出去逛逛」進大街：先到公會打雜或學門手藝、認識六位少年。秋天黃巾才會來。 | 02 教學彈窗內文 | 缺 | 字面值在 assets/scripts/ui/core/FirstYearOnboardingCard.ts，無鍵 |
| 轉蛋 | 03／04 商城子選單 | 有：UI_NAV_GACHA = Gacha | 子選單按鈕 |
| 商店 | 03／04 商城子選單 | 有：UI_NAV_SHOP = Shop | 子選單按鈕 |
| 倉庫 | 03／04 商城子選單 | 有：ui.warehouse.title = Depot | 子選單按鈕 |
| 背包 | 03／04 商城子選單；05 背包頁 | 有：ui.bag.title = Bag | 子選單按鈕與頁首 |
| 通行證 | 03／04 商城子選單 | 有：ui.shopHome.pass = Pass | 子選單按鈕 |
| 縣府佐官 | 03／04 商城子選單；07 武將子選單 | 有：ui.officer.tier_2.title = County Aide | 390 版擠成多行 |
| 開放 | 03／04／07／12 子選單鎖定標籤 | 缺 | 標籤字，無完整鍵 |
| 求籤令 | 05 背包頁 | 有：item.name.ITEM_ORACLE = Oracle Lot | 物品名仍顯示中文，見不確定項 |
| 竹簡 | 05 背包頁 | 有：item.name.ITEM_BAMBOO_SLIP = Slips | 同上 |
| 試用券 | 05 背包頁 | 有：item.name.ITEM_TRIAL_TICKET = Trial Ticket | 同上 |
| 武將名冊 | 07 武將子選單 | 缺 | 無標籤鍵，僅見句子（todayThree.task.view_roster = Open the general roster once） |
| 傭兵結義 | 07 武將子選單 | 缺 | 無鍵 |
| 結緣 | 07 武將子選單；11 培育 | 缺 | 無標籤鍵，僅見句子（ui.breed.confirm） |
| 成人禮 | 07 武將子選單；11 培育 | 缺 | 無標籤鍵，僅見句子（ui.fate.script.job_change） |
| 郡守 | 07 武將子選單；12 出征子選單 | 有：ui.officer.tier_3.title = Prefect | 390 版斷行 |
| 英靈 | 07 武將子選單；11 培育 | 缺 | 無標籤鍵，僅見 ui.spirit_codex.title = Spirit Codex（「英靈圖鑑」） |
| 州牧 | 07 武將子選單；12 出征子選單 | 有：ui.officer.tier_4.title = Governor | 同上 |
| 道場總覽 | 07 武將子選單；11 培育 | 有：ui.more.item.dojo = Dojo Overview | 同上 |
| 榮譽牆 | 07 武將子選單 | 有：ui.honor_wall.btn_entry = Honor Wall | 同上 |
| 許願祭壇 | 08 許願頁標題；大廳入口 | 有：UI_HALL_WISH_ALTAR = Wish Altar | 入口已英文，頁內仍中文 |
| 許願池——第 3 巡（18:00）｜本巡剩 3 項 | 08 許願頁 | 缺 | layouts/wish-altar-main.json 寫死（layout 為「第 1 巡 06:00」，執行期為「第 3 巡」） |
| 進行中 0/5｜加速卡 ×0（每張 -2 小時）｜靈玉 1500（無卡時 5 靈玉 1 張） | 08 許願頁 | 缺 | 同上 |
| 每日補貼：今日已補 糧草 +400｜地窖保底：糧草 1500、黃金 600 | 08 許願頁 | 缺 | 同上；字面值亦見 GameSession.ts、DailySubsidy.ts、CellarProtection.ts |
| 空位 | 08 許願頁 | 有：ui.hall.slot.empty = Empty | 5 格重複出現 |
| 補元散 ×1｜8 小時 | 08 許願頁 | 部分：item.name.ITEM_VITALITY_PILL = Vigor Pill | 只有道具名，整行缺 |
| 許願 | 08 許願頁按鈕 | 有：ui.portrait.hud.wish = Wish | 按鈕 |
| 領取 | 08 許願頁按鈕 | 缺 | 無完整按鈕鍵（ui.bag.wishReady 為句子） |
| 戰場 | 12 出征子選單 | 有：UI_NAV_BATTLE = Battle | 子選單按鈕 |
| 外交・征伐 | 12 出征子選單 | 缺 | 字面值在 LobbyCityHubController.ts；僅見「征伐」相近鍵（ui.rival.ux.campaign = Campaign） |
| 洪戰 | 12 出征子選單 | 有：UI_NAV_FLOOD = Flood | 子選單按鈕 |
| 出巡 | 12 出征子選單 | 有：ui.outing.title = Patrol | 子選單按鈕 |

統計（以字串計，同字串跨頁只計一次，共 63 條）：
- 有譯文：40 條
- 部分有：6 條（虎豹騎、陷陣營、大戟士、連弩手、出征編制、補元散）
- 缺：17 條（祭、圖、同盟、出戰主將、點「出去逛逛」句、到公會打工句、開放、武將名冊、傭兵結義、結緣、成人禮、英靈、許願池行、進行中行、每日補貼行、領取、外交・征伐）

## 二、鍵名露出清單

- 目前 ui-audit-en/txt 文字證據中，未見 ui.xxx.yyy 或 UI_XXX 形式的鍵名露出。
- 本次掃描結果：鍵名露出 0 條。

## 三、不確定項

1. 寫死中文的版面字串：大廳與子選單多數字串寫死在 assets/resources/ui-spec/layouts/*.json（例如 lobby-hall-screen.json 第 982 行「推進一季」）。這些字串有英文鍵也不一定會顯示英文。是否會轉譯，需 UI製作組確認綁定方式。
2. 道具名稱：求籤令、竹簡、試用券已有 item.name 英文鍵，但 05 背包頁仍顯示中文。原因待查。
3. 單位名括號：虎豹騎、陷陣營等的「（重騎兵）」「（重步兵）」等括號說明，英文鍵未查到對應，只列部分。
4. 武將名：畫面上的「蔡琰」「趙雲」未查英文名。
5. 圖示字：「祭」「圖」無鍵也不在 layouts，來源待 UI製作組確認（可能為美術圖或另一處字串）。
6. 內容差異：wish-altar-main.json 寫「第 1 巡（06:00）」，執行期文字為「第 3 巡（18:00）」。非英文露出問題，僅供參考。
7. 「（施工中）」「金」「銀兩」等在 1280 txt 也仍為中文，但 11 份 md 只提「英文只翻到標題與資源列」，兩者描述不一致，以 txt 為準。
8. 題 06 任務板、題 09 世界地圖、題 10 地圖 Back 在 txt 中未見新增中文，本表未列。
9. 內政（domestic）與 switch 頁不在題 01～12 範圍，未列入。
