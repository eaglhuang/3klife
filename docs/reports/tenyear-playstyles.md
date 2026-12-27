# 十年試玩補測（wt-j be7d493366，firstYearRework 開，固定亂數種子）

## 結論
- 卡死：無。peace／idle／spend／spend 不扣糧／spend 只花前 5 年／explore 各 40 季都換得了季。
- 壞檔：無。每組每年存讀 10/10 成功，快照差異 0（只比存讀前後，沒測重開行程讀檔或舊版存檔）。
- 破產：銀、金、糧、兵花光後都有回升。民心掉到 0 後幾乎回不來（見 G1，靠腳本直接扣糧才觸發）。
- 原測試：TEN_YEAR=1 通過；預設十年結果 JSON 與改動前完全相同；tsc 0。

## 遊戲問題
- G1 民心回復太慢：糧足每季 +1、缺糧 -5、守城敗 -3（core/systems/CityEconomy.ts:43）。第 3～5 年民心 0，之後停止扣糧、糧回到 3965，第 10 年仍只有 1。另有賑濟任務 +15（同檔 :52，未測）。
  重現：TEN_PLAY=spend TEN_SPEND_YEARS=5。不扣糧（TEN_NO_INJECT=1）時民心最低 53，真入口沒能把糧花到缺糧。
- G2 0 歲嬰兒可任郡城縣令（黃金加成照算）：GameSession.ts:8043 setMagistrate 與 ui/core/DomesticSessionDeps.ts 的 magistrateCandidates 都沒有年齡限制（內政主事有，assignGovernor 內）。重現：TEN_EXPLORE=1，首次任命者 age=0。
- G3 一般裝備疑似拿不到：十年庫存列 0；grep 找不到任何產生裝備列的程式（equipGear 在 GameSession.ts:3730）。可能是尚未實作。
- G4 趙雲的已學戰法「百鳥朝鳳」不在技能登錄表，skill.upgrade 回 INVALID_SKILL（data/generals.json 約 :1525；shared/skill/SkillService.ts:115）。是否該可升級未確認。
- 觀察：年終守城 defense-tier-3 常敗（spend 0/9、不扣糧 1/9、peace 3/9、原玩法 3/9、idle 6/9、explore 8/9）。戰鬥是委任代打，各組亂數走向不同，不能直接當平衡結論。

## 各玩法逐年摘要（年末：糧/兵/銀/金/民心/聲望）
| 玩法 | Y1 | Y3 | Y5 | Y10 |
|---|---|---|---|---|
| 原玩法 | 1902/1986/865/410/61/15 | 3344/1886/1185/344/67/53 | 5013/1608/1505/297/74/63 | 7287/2242/2305/343/73/126 |
| explore | 2198/2424/835/250/61/20 | 3876/2139/1152/687/73/60 | 5838/2666/1479/664/85/113 | 8578/2437/2210/328/98/203 |
| peace 不主動出征 | 1936/3000/865/260/64/5 | 3436/1782/1185/430/66/15 | 5246/1728/1505/385/73/40 | 7764/2514/2305/205/84/65 |
| idle 只按換季 | 1316/3000/830/1000/64/0 | 2784/1936/1150/1000/76/0 | 4279/3000/1470/1000/83/0 | 7065/2710/2270/1000/100/0 |
| spend（扣糧） | 368/1906/114/400/37/15 | 157/2787/42/80/0/40 | 173/3000/41/20/0/55 | 163/3000/47/12/0/100 |
| spend 前5年 | 同上 | 同上 | 同上 | 3965/2227/841/12/1/120 |
| spend 不扣糧 | 1902/1986/114/400/61/15 | 3314/2250/42/400/59/40 | 4840/2072/41/282/61/55 | 7037/2271/47/23/60/100 |
- idle 十年沒事擋住換季；招募券 12、金 1000 原封不動，沒生子嗣。

## 新探系統（explore；每項每年做成 1 次即停，件數＝做成的年數/10）
| 系統 | 件數 | 失敗原因（次＝季） |
|---|---|---|
| 靈玉商店（ShopChooseController） | 10 | 無 |
| 雜貨鋪買／賣作品（GroceryShopController） | 10／10 | 無 |
| 市集收購賣物品（LifeMarketSellController） | 0 | 庫房沒有收購表內物品 40（前置是小遊戲產物，腳本沒玩） |
| 掛單看板買進（buyMarketListing） | 10 | 第 1 季無掛單 1 |
| 他國通商（tradeWithRival） | 10 | 邦交不足 2（正常） |
| 街上互動（applyFriendshipAction）／送作品（giftLifeWork） | 10／10 | 無 |
| 欠薪送禮 | 0 | 十年沒有欠薪者（前置不成立） |
| 手藝成品入帳 | 10 | 無 |
| 裝備穿戴 | 0 | 庫存列 0（G3） |
| 技能升級 | 0 | INVALID_SKILL 36（G4）、MAX_LEVEL 4 |
| 編隊軍師副將（setSortieSupport）／內政主事（assignGovernor） | 10／10 | 無 |
| 郡城縣令 | 7 | 第 1～3 年沒有親生子嗣（正常） |

## 腳本限制與捷徑
- 原 driver 的捷徑照舊（彈窗替身、戰鬥委任代打、多數行動直呼服務）。新系統走控制器或服務方法，沒按按鈕、沒畫畫面。
- 手藝成品：假設小遊戲成功，直接 playWorkOutput＋addPracticeWork（每年 2 件，不扣修習次數）。
- spend 的糧：通商用盡後用 session.adjustFood 直接扣到 0（注入，非玩家行為）。掛單、雜貨鋪賣、交友送禮在 spend 沒做。
- peace 仍會打年終守城與季節關卡（換季流程強制）。idle 只看劇情卡、按確認框主鈕、打被強制的戰鬥。
- 沒探：出遊、道場、俘虜、酒宴、元寶抽卡、套牌、道具使用、主公官階試煉、賑濟任務。

## 重跑
檔案：tests/TenYearPlayDriver.ts、tests/TenYearPlayExplore.ts。環境變數 TEN_PLAY=idle|peace|spend、TEN_EXPLORE=1、TEN_NO_INJECT=1、TEN_SPEND_YEARS=N。
`TS_NODE_PROJECT=tsconfig.test.json TEN_FY=1 TEN_YEARS=10 TEN_OUT=out.json TEN_PLAY=spend node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/TenYearPlayDriver.ts`（每組約 80 秒）
