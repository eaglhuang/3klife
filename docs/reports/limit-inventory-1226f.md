# 全遊戲「次數／數量限制」清單（1226-f，只列不改）

基準：cloud/stack-1226-e @ 3eecda0c1。掃描資料 JSON、程式常數、server-cf。
「防什麼」是我依註解與數值推斷；沒有逐項實機確認是否已接到畫面。
使用者通則（修業商店裁定）：兌換量用「玩家拿得到的總量」控制，不限制能換多少。

## 一、付費／商城相關（單獨標出，建議都先不動，逐項請使用者裁定）

| 項目 | 位置 | 上限 | 防什麼 | 拿掉的風險 | 建議 |
|---|---|---|---|---|---|
| 通商刷新（付費刷新令） | shared/economy/RivalTradePricing.ts、core/systems/RivalTrade.ts | 同季同國只能刷新 1 次 | 花玉璧無限洗交易 | 付費直接換資源無上限，影響公平 | 請裁定 |
| 每日免費＋超額扣玉璧 | core/systems/PaidFeatureQuota.ts（server-cf 同用） | 每日免費 1 次，之後每次 60 玉璧 | 這是計價，不是硬上限 | — | 保留 |
| 禮包限購 | core/systems/GiftBundle.ts purchaseLimit | 機制有；沒找到任何帶值的商品 | 超值包重複買 | 上架超值包後可無限買 | 保留機制 |
| 商店限購 | shared/shop/ShopRules.ts（終身上限） | 機制有；本機預設商店清單是空的 | 同上 | 同上 | 保留機制 |
| 付費商品週期限購表 | server-cf/src/do/schema.ts purchase_limit | 有資料表；src 內沒找到寫入處 | 儲值商品週期限購 | — | 接儲值時再定 |
| 轉蛋保底 | gacha 設定 hardPity 50 | 保底（保障，不是限制） | — | 拿掉對玩家不利 | 保留 |

## 二、兌換／購買類（通則主要對象）

| 項目 | 位置 | 上限 | 防什麼 | 拿掉的風險 | 建議 |
|---|---|---|---|---|---|
| 修業商店學識點 | academy-skill-points.json | 原每季 40 | — | — | 已出補丁取消 |
| 道場信物換家門積分 | dojo-spar-config.json tokenHouseScoreCapPerSeason | 每季 300（約 5 枚） | 存信物一次灌積分 | 積分榜被囤貨衝高；信物產出本身每季限 12 | 可拿掉（來源端已限） |
| 國與國交易次數 | RivalTradePricing.ts TRADES_PER_SEASON | 每季每國 2 次、每次糧 100 | 固定匯率來回套利、資源瞬間搬移 | 高：固定價＋結盟 8 折可大量轉換 | 保留；要拿掉須先改成越換越貴 |
| 食物換軍糧 | life/food-to-grain.json perSeasonCapGrain | 每季 120 糧 | 生活產品變無限軍糧 | 高：庫存一次倒出，軍糧失去意義 | 請裁定（依通則應改調換率） |
| NPC 收購掛單 | npc-market-buyer.provisional.json | 每季 4 筆／12 件／預算 300 金 | NPC 無限印錢 | 高：這是金錢來源上限 | 保留（屬來源量控制） |
| 雜貨鋪／茶肆消費 | life-shop-consume.json perSeasonLimit | 各每季 3 次 | 花錢刷心情 | 中：心情可花金拉滿 | 可拿掉（用價格遞增代替） |
| 加購互動次數 | life-interaction-quota.json | 免費 6＋加購最多 12，價 5→15 銀 | 花銀刷好感 | 中高：銀多即可刷滿關係 | 請裁定 |
| 訊息打聽 | life-tipoff-config.json | 每季 12、熟客免費 3、任務 1–2 | 刷情報與獎勵 | 中 | 保留（屬內容量） |
| 媒人／招收義子 | family-config.json | 每年 2／1 次 | 家族人數暴增 | 高：人口與生育系統失衡 | 保留 |
| 入學令 | item-config.json、NurtureService.ts | 每季發 1、持有 3、每季入學 2 | 一次開很多培育 | 高：培育成果量失控 | 保留 |

## 三、產出／領取類（本身就是「總量控制」，依通則應保留）

| 項目 | 位置 | 上限 |
|---|---|---|
| 道場信物產出 | dojo-spar-config.json | 每季 12 |
| 滿分盲盒（超過給普通盒，使用者 12/21 定） | mystery-box.json | 每日 3 |
| 領悟獎勵 | reward-config.json insight.dailyCap | 每日 3 |
| 打工 | life-work-jobs.json、life-workshop-labor.json（關閉中） | 每季 4 |
| 技能修練小玩法 | life-skill-practice-mini.json | 每人 3、主角 6 |
| 街頭切磋 | life-street-practice.json | 每將 15、合計 60、經驗每日 12 |
| 武將成品產出 | general-product-season.provisional.json | 每人每季 3 |
| 友誼行動 | friendship-action-weights.json perSeasonCap | 各行動每季 1–3 |
| 出遊好感變動 | core/outing/OutingWriteback.ts SEASON_CAP | 每季 ±10 |
| 街坊讚語 | street-praise-lines.json | 每季 3 |
| 神諭令 | PlayerInventory.ts ORACLE_TOKEN_PER_SEASON | 每季 1 |

## 四、行動頻率類（不是換或買，列出備查，建議保留）

| 項目 | 上限 |
|---|---|
| 極速決戰（quick-resolve-config.json） | 每日免費 3，之後耗軍令狀 |
| 天下征鋒（ExtremeTaskBoard.ts） | 每週免費 3，之後耗挑戰令 |
| 借好友教官（FriendBorrow.ts） | 每日 1 |
| 學府借將（academy-borrow-rules.json） | 每年 2 |
| 出征次數（campaign-quota-tuning.json） | 每季 2 |
| 外交拜帖（RivalNations.ts） | 每季每國 2 |
| 傳承／開蒙（LineageTitles.ts、ritual-kaimeng.json） | 每年 3 |
| 虎符變更（TallySlotView.ts） | 每將每季 1 |
| 投擲互動（life-throw-events.json） | 每日 14、同對象 3、比試每季 6 等 |
| 展示投稿（life-showcase.json） | 每季 2 |
| 說書聆聽（life-storyteller-listen.json） | 每季 3 |

## 沒涵蓋

- 技能效果裡的「每年／每季一次」（life-skill-ultimates.json 等）與世界事件產生上限、AI 行為上限：屬玩法規則，未列。
- 貨幣規格文件裡的「每季最多捐 5000 銀」只見於文件，本次沒找到對應程式。
- 金銀互換、糧食兌換、錢莊：設定檔裡沒看到次數上限。
