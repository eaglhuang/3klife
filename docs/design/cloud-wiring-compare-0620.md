# 城市升級／打探雲端接線比對（0620）

基準 a4132ea58f；r41 試合併 d07f168715；合併後基準樹 BASE10 = 029bae7a6a86e58132ad5defd87b920c841b1f17。
合併衝突：GameSession 的 `_idleProposalHost.adults` 取 `isAdultAge(g.age) && !this.isLivingInstructor(g.id)`（兩條件都保留，r41 的 minAge 條件未採用）；LobbyScene 只留 attachMountCards 一行，OpeningStory 重複 import 刪除（已在 489 行）。

## (a) 輸入形狀
- 雲端 load／apply 用 CityStatusFake（九項＋經驗＋季內加成＋貢獻者）；我方用 cityStatusViewOf（十項 items、rough／full、yearly）。
- 九項對應見 (d)：八項有對應，民生（livelihood）無對應 → load() 回 stat-unmapped，不補 0。
- 季內加成、貢獻者：我方無對應，給空陣列，畫面不顯示。圍城：我方無，固定 false，不顯示。

## (b) 費用與暫停
- 雲端升級扣銀／糧（STAGE_RULES：300／800／2000／5000 銀），且圍城或治安低於 30 暫停；我方 applyCityUpgrade 不收費、無暫停。
- 接線：CheckResult.cost 固定 0（我方規則不收費），畫面不顯示任何費用，不造數字。
- 打探銀兩（25／60／120）是我方既有扣款（cityScoutPrice），不屬於升級費，照常顯示。

## (c) async 與 sync
- purchaseCityScout 是 async（扣款走 UI port 的 wallet.spend），不是純包裝（含價格、同城鎖、hold、pay），所以不改它。
- 雲端 scoutCity 入口是同步，轉接層不能 await → 本輪不注入 CityScoutService（cloudScoutSource 維持 not-available）；打探真路徑是 purchaseCityScout + GameSession.cityScreen（我方真函式）。
- 升級的 perform 是同步（applyCityUpgrade 同步），可直接接。

## (d) 代碼對照
| 雲端 | 我方 |
|---|---|
| exp-short | exp（條件 code `exp`） |
| item-short | item（條件 code 為產業 id） |
| cond-<stat> | 無（我方以產業門檻 item 表示） |
| large-type-missing | large_type_not_chosen（條件 `large_type`） |
| already-max | max_tier |
| flag-off | flag_off（另有 cityPagesOn 閘門也回 flag-off） |
| not-player-city | not_player_city（雲端原無，本輪新增） |
| besieged／order-low | 無（我方無） |
| not-available | 未注入轉接 |
| 規模 ruin／small／mid／large／capital | ruined／small／middle／large／capital |
| 民生 livelihood | 無 |
| 建設 construction | construction |
| 治安 order | security |
| 土地肥沃 fertility | soil |
| 漁業 fishing | fishing |
| 畜牧打獵 livestock | herding |
| 商業 commerce | commerce |
| 餐飲 dining | catering |
| 工具產業 tools | tool |
| （雲端無） | education（我方有，不顯示於九項） |
| 打探 no-silver | no_silver |
| 打探 season-limit／own-city／unknown-city／bad-level／flag-off | city.scout.limit／own／unknown／level／off |
| gained（字串） | added.code（代碼；畫面需 i18n，本輪未加鍵） |

## (e) 首升門檻與其他門檻（以我方為準，本輪不改規則）
- 首升：雲端 toSmall 經驗 40；我方 ruined→small 經驗 20（city-exp.provisional.json steps[0]）。不同。
- 其餘雲端：toMid 100、toLarge 200 + 商業 70、toCapital 300 + 建設 75 + 民生 70；我方：small→middle 270、middle→large 700 + 大城類型、large→capital 1400 + 主產業 80 + 副產業 60。全部不同。
- 因此接線路徑不走雲端 evaluate()（它會用假門檻判斷），改用我方 cityUpgradeCheck／applyCityUpgrade；evaluate() 只留給 FAKE 與 test 來源。
- 開關：雲端閘門 cityPagesOn 與我方 ?cityTribute=1 各自獨立，兩者都要開。
