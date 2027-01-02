# 貨幣分工定案修訂清單、商品代號對照與黃金贈送提案（v1）

> **定位**：依總 PM `20270102-2302-總PM-貨幣分工定案與商品代號對照.md` 建檔。
> **重要聲明**：
> - **第一章「貨幣分工」為製作人 `2027-01-02` 已定案**。
> - **第二章為「修訂清單（先列、不改正文）」**，尚未改動任何既有規格正文。
> - **第四章「黃金免費贈送來源」全部標為「提案，待製作人決定」**。

---

## 一、貨幣分工（製作人 `2027-01-02` 已定案）

| 貨幣 | 正式定位 |
|---|---|
| **黃金** | **免費送的商城貨幣** |
| **靈玉** | **付費的商城貨幣** |
| **銀兩** | **武將薪水、買賣、養兵、升級等日常開銷** |

- 三種貨幣**嚴格不能互換**（繞路換也要堵）。
- 舊規格「`1` 黃金＝`100` 銀兩」**作廢**。
- 舊規格「市場用黃金」**作廢**。
- **扣款順序（2027-01-02 已定案，來源：`20270102-2314`／`20270102-2346`）**：**先扣黃金（免費），不足再扣靈玉（付費）**；畫面與帳務皆須分開顯示與記錄（日本法規）。
- **全面改給銀兩（2027-01-02 已定案，來源：`20270102-2338`／`20270102-2346`）**：**現在給黃金的地方全部改為銀兩**；黃金放出管道由製作人另外討論，本次不動。
- **全國貿易**（含 `regional-specialty-trade-sample6.v1.md`、`cap2-supplement`、`military-supplies-trade-supplement.v1.md`）：買賣價**一律用銀兩寫**。

---

## 二、黃金用途修訂清單（先列、不改正文）

以下盤點 `origin/planning/antigravity` 內提及「黃金」用途之規格與任務文件章節，逐條標註處理方向（**本次不改正文**）：

| # | 文件路徑與章節／行號 | 原用途說明 | 修訂方向 |
|---:|---|---|---|
| 1 | `docs/planning/item-distribution-loop-and-urgent28.v1.md` L32 | 商城／百寶閣消耗：黃金／玉璧 | **留商城**（並把舊稱「玉璧」對齊「靈玉」，先扣黃金再扣靈玉，畫面與帳務分開） |
| 2 | `docs/planning/item-distribution-loop-and-urgent28.v1.md` L66 | 虎符精華 4★→5★ 突破消耗（配銀兩／黃金） | **要改銀兩**（日常養成升級改統一用銀兩，勿混商城貨幣） |
| 3 | `docs/agent-briefs/tasks/PROG/PROG-2-0073.md` L31、L44 | 監獄勸降招募消耗（黃金＋城市兵源） | **要改銀兩**（日常招降屬銀兩開銷，且不再扣轉蛋錢包） |
| 4 | `docs/agent-briefs/tasks/PROG/PROG-2-0082.md` L30、L34 | 招募花的黃金從抽卡錢包扣 | **要改銀兩**（切斷與商城／抽卡錢包互通，避免繞路互換） |
| 5 | `docs/agent-briefs/tasks/PROG/PROG-2-0281.md` L30～L32 | 內政商業→黃金 100、偵查→黃金 30 | **要改銀兩**（商業／偵查為日常經濟收入） |
| 6 | `docs/agent-briefs/tasks/PROG/PROG-2-0287.md` L14、L26 | 傭兵每日薪水（黃金＋美酒） | **要改銀兩**（薪水屬日常開銷） |
| 7 | `docs/agent-briefs/tasks/PROG/PROG-2-0296.md` L18 | 商業黃金交給錢包回呼 | **要改銀兩** |
| 8 | `docs/agent-briefs/tasks/PROG/PROG-2-0306.md` L14 | `DomesticWire` 黃金交 `grantGold` | **要改銀兩** |
| 9 | `docs/agent-briefs/tasks/PROG/PROG-2-10838.md` L17 | 府庫小元件：顯示府庫黃金與薪水支出 | **要改銀兩**（府庫改統一顯示銀兩，避免與免費商城黃金混淆） |
| 10 | `docs/agent-briefs/tasks/PROG/PROG-2-10923.md` L4、L17 | 黃金換糧草區間分離 | **要改銀兩**（改為「銀兩換糧草」，堵住商城貨幣換資源） |
| 11 | `docs/agent-briefs/tasks/PROG/PROG-2-10952.md` L26 | 每季黃金變化＝商業稅＋NPC 注入 | **要改銀兩** |
| 12 | `docs/agent-briefs/tasks/PROG/PROG-2-10970.md` L13、L16、L19、L30 | 雜貨鋪銀兩／府庫黃金換算（`1 金＝100 銀兩`） | **作廢／移除換算**（三種貨幣不能互換，繞路換也要堵） |
| 13 | `docs/agent-briefs/tasks/PROG/PROG-2-10979.md` L14、L16、L28、L34 | 食物成品換糧草接上黃金換糧匯率 | **要改銀兩** |
| 14 | `docs/agent-briefs/tasks/PROG/PROG-2-10985.md` L24 | 軍糧下架（黃金與個人錢包不變） | **要改銀兩**（文案改「銀兩與商城錢包不變」） |
| 15 | `docs/agent-briefs/tasks/PROG/PROG-2-11018.md` L14、L16、L28、L31 | 生活圈府庫條（黃金／銀兩） | **要改銀兩**（右上日常資源條改顯示銀兩；免費黃金改歸商城／抽卡入口顯示） |

> 註：`famous-horses-24-spec.v1.md` 之「黃金巨匠」「黃金船」「黃金旅程」與 `rivals-zhuge-zhouyu-3yr-and-bold-10.v1.md` 之「黃金搭檔」皆非貨幣，不需修改。

---

## 三、52 項商品表對照欄（`good_*` vs. 雜貨鋪 `grocery-shop.json`）

- 來源：`local/v66-final:assets/resources/data/market-goods-provisional.json`（`52` 項）與 `assets/resources/data/grocery-shop.json`（`12` 項）。
- **結論**：兩套表原本各自獨立，目前僅 **`5` 項近義重疊**、**`47` 項標「非特產」（不用硬對）**；另雜貨鋪有 **`7` 項**不在 52 項商品表中。建議後續統一決定「各自維護（雜貨鋪＝日常食材調味料、市集＝特產貿易）」或「合併共用代號」。

| # | `good_*` 代號 | 名稱 | 分類 | 底價(銀兩) | 雜貨鋪 `itemId` 對照 |
|---:|---|---|---|---:|---|
| 1 | `good_smithing` | 精鐵軍械 | craft | 45 兩 | **非特產** |
| 2 | `good_cooking_brew` | 軍糧佳餚 | food | 22 兩 | **非特產** |
| 3 | `good_fishing` | 鮮魚肉 | nature | 12 兩 | dried_fish（魚乾／鮮魚，近義參考） |
| 4 | `good_chess_art` | 手抄棋譜 | letters | 20 兩 | **非特產** |
| 5 | `good_herbal` | 金創丹藥 | medicine | 35 兩 | **非特產** |
| 6 | `good_music_tea` | 名茶琴譜 | music | 24 兩 | tea_leaf（僅茶類部分重疊） |
| 7 | `good_weaving` | 軍服布匹 | craft | 25 兩 | **非特產** |
| 8 | `good_carpentry` | 軍用木件 | craft | 30 兩 | **非特產** |
| 9 | `good_horse_care` | 精選馬料 | nature | 26 兩 | **非特產** |
| 10 | `good_farming` | 時蔬糧包 | nature | 10 兩 | rice（米糧，近義參考） |
| 11 | `good_hunting` | 獵獲獸肉 | nature | 20 兩 | **非特產** |
| 12 | `good_poetry` | 詩賦卷軸 | letters | 18 兩 | **非特產** |
| 13 | `good_divination` | 占星卦盤 | letters | 22 兩 | **非特產** |
| 14 | `good_acupuncture` | 銀針藥包 | medicine | 32 兩 | **非特產** |
| 15 | `good_sword_dance` | 演武劍穗 | music | 25 兩 | **非特產** |
| 16 | `good_archery` | 精製羽箭 | martial | 28 兩 | **非特產** |
| 17 | `good_spear_drill` | 長槍槍頭 | martial | 30 兩 | **非特產** |
| 18 | `good_storytelling` | 說書話本 | market | 15 兩 | **非特產** |
| 19 | `good_trading` | 商路契書 | market | 25 兩 | **非特產** |
| 20 | `good_snacks` | 乾糧點心 | food | 15 兩 | **非特產** |
| 21 | `good_carving` | 雕花玉佩 | craft | 42 兩 | **非特產** |
| 22 | `good_dyeing` | 靛藍染布 | craft | 24 兩 | **非特產** |
| 23 | `good_rope` | 結實麻繩 | craft | 14 兩 | **非特產** |
| 24 | `good_tofu` | 鮮製豆腐 | food | 12 兩 | **非特產** |
| 25 | `good_pickling` | 軍用醃菜 | food | 24 兩 | **非特產** |
| 26 | `good_noodles` | 手工乾麵 | food | 14 兩 | **非特產** |
| 27 | `good_tea_roast` | 烘焙茶餅 | food | 22 兩 | tea_leaf（茶葉，近義參考） |
| 28 | `good_woodcutting` | 營建木材 | nature | 18 兩 | **非特產** |
| 29 | `good_foraging` | 山野鮮蔬 | nature | 10 兩 | bamboo_shoot / lotus_root / winter_melon（季蔬近義參考） |
| 30 | `good_stargazing` | 星象簡圖 | letters | 160 兩 | **非特產** |
| 31 | `good_riddles` | 燈謎雅箋 | letters | 15 兩 | **非特產** |
| 32 | `good_seal_carving` | 石雕私印 | letters | 32 兩 | **非特產** |
| 33 | `good_bonesetting` | 接骨夾板 | medicine | 30 兩 | **非特產** |
| 34 | `good_decoction` | 煎煮湯藥 | medicine | 30 兩 | **非特產** |
| 35 | `good_midwife` | 安產藥包 | medicine | 28 兩 | **非特產** |
| 36 | `good_massage` | 活血藥油 | medicine | 22 兩 | **非特產** |
| 37 | `good_flute` | 竹製橫笛 | music | 20 兩 | **非特產** |
| 38 | `good_drumming` | 軍陣戰鼓 | music | 28 兩 | **非特產** |
| 39 | `good_singing` | 曲譜抄本 | music | 18 兩 | **非特產** |
| 40 | `good_puppetry` | 木偶戲具 | music | 24 兩 | **非特產** |
| 41 | `good_staff` | 硬木齊眉棍 | martial | 26 兩 | **非特產** |
| 42 | `good_dagger` | 飛刀囊袋 | martial | 18 兩 | **非特產** |
| 43 | `good_street_stall` | 市集貨箱 | market | 16 兩 | **非特產** |
| 44 | `good_ferrying` | 渡船纜索 | market | 18 兩 | **非特產** |
| 45 | `good_pottery` | 精陶酒甕 | craft | 24 兩 | **非特產** |
| 46 | `good_beekeeping` | 純淨蜂蜜 | nature | 20 兩 | **非特產** |
| 47 | `good_calligraphy` | 名家字帖 | letters | 150 兩 | **非特產** |
| 48 | `good_painting` | 丹青畫軸 | letters | 30 兩 | **非特產** |
| 49 | `good_wrestling` | 練武護腕 | martial | 20 兩 | **非特產** |
| 50 | `good_appraisal` | 鑑寶放大鏡 | market | 30 兩 | **非特產** |
| 51 | `good_jade_carving` | 玉器雕件 | craft | 40 兩 | **非特產** |
| 52 | `good_paper_making` | 精製宣紙 | craft | 35 兩 | **非特產** |

### 雜貨鋪 `grocery-shop.json` 尚未對應至 `good_*` 的 7 項品項
| # | `itemId` | `nameKey` | 類型 | 底價(銀兩) | 上架規則 |
|---:|---|---|---|---:|---|
| 1 | `salt` | `life.grocery.item.salt` | grocery | 8 兩 | 常備輪替 |
| 2 | `vinegar` | `life.grocery.item.vinegar` | grocery | 10 兩 | 常備輪替 |
| 3 | `oil` | `life.grocery.item.oil` | grocery | 14 兩 | 常備輪替 |
| 4 | `soybean` | `life.grocery.item.soybean` | ingredient | 6 兩 | 常備輪替 |
| 5 | `chili` | `life.grocery.item.chili` | ingredient | 7 兩 | 常備輪替 |
| 6 | `watermelon` | `life.grocery.item.watermelon` | ingredient | 8 兩 | 季節限定(1) |

---

## 四、黃金免費贈送來源提案（**全部標為提案，待製作人決定**）

- **現行基準**：每日免費送靈玉約 **`175`**，抽卡單抽 **`150`**。
- **新分工目標**：每日免費贈送改為發放 **黃金**，總量對齊現行約 **`175` 黃金／日**（維持每天可單抽 `1` 次的體感，抽卡單抽價暫不更動）。

| 來源 | 頻率 | 建議單次／每日黃金（提案） | 設計理由 |
|---|---|---|---|
| **每日登入簽到** | 每日 | `50` 黃金 | 低門檻穩定領取，輕鬆無壓力（對齊 `D-400`） |
| **日常活躍／生活小任務** | 每日 | `75` 黃金（分 3 段各 `25`） | 鼓勵逛生活圈、內政或巡邏小互動 |
| **每季內政／巡邏結算** | 每季（折合每日約 `25`） | `25` 黃金（等值日均） | 玩主流程就能自然存到免費商城幣 |
| **成就／里程碑／節慶** | 不定期（折合每日約 `25`） | `25` 黃金（等值日均） | 提供驚喜感與節慶回饋 |
| **合計（日均）** | — | **約 `175` 黃金／日** | 對齊現行免費靈玉節奏 |

> 註：**絕不提供「銀兩 ⇄ 黃金 ⇄ 靈玉」任何直接或間接兌換管道**；扣款順序已定案為「**先扣黃金，不足再扣靈玉**」（來源：`20270102-2314`／`20270102-2346`）；黃金放出管道由製作人另外討論，本次不動。

---

## 五、特產重排銜接狀態
- 現行 `12` 種特產超過 `2` 城之完整違規統計與重排樣本（方案甲 +10／方案乙 +42），已交付於 `docs/planning/regional-specialty-cap2-supplement.v1.md`（SHA `0171d5bec3`），待製作人拍板方案甲／乙後一併重排全部 `61` 城。
