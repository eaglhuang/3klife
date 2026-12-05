# 生活場景 UI 規格：市井大街 24 間店（f）

> 對應任務：PM 派工（2026-12-04 04:15）(f) ＋ AG-26 審稿修訂 ＋ 2026-12-05 PM 覆核定案（24 間）  
> 更新於：PR `#3096`（分支 `antigravity/scenario-and-shimen-specs`）  
> 說明：只寫版面與互動規則，不寫台詞本文；數值皆標 `provisional: true`。**敵將天生虎符（傳奇＋史詩）不在本次範圍。**  
> 對應資料檔：`prototypes/life-proto/data/shops.json`（`feat/life-proto-1204` / PR `#3086`，**尚未併入 `master`**，目前實際筆數為 **24 筆**，含 `pawn` 當鋪、`armory` 兵器鋪）、`assets/resources/data/life-skill-catalog.json`（50 項）、`assets/resources/data/market-goods-provisional.json`

---

## 一、共用契約與各店獨立版面原則

- **共用部分**：僅共用資料欄位結構（`shopId`、`ownerSeed`、`skillId`、`goodIds[]`）與 i18n key 命名規範。
- **各店獨立設計**：每棟店的版面配置、店員位置、可互動點與遠看標識各自定義，讓玩家一眼可辨不同店面。
- **街景版面與角色大頭比例（12/05 定案）**：街景版面採 **A 版**；街上角色大頭縮成原尺寸 **75%**。
- **待建 i18n key 註記**：`ui.lineage.*`、`ui.guide.name` 等尚缺之 i18n key 列為待建項目，不阻塞本規格合併。

---

## 二、24 間店對應生活技能、UI 入口與版面個性（對齊街景 A 版）

| # | 店鋪 ID／名稱 | 對應生活技能（50 項） | UI 入口類型 | 版面個性（店員位／互動點／價格庫存） |
|---|---|---|---|---|
| 1 | `inn` 客棧 | `noodles`, `snacks`, `cooking_brew` | 歇息恢復＋情報＋練習入口 | 櫃檯掌櫃、廂房歇息點、食宿標價條 |
| 2 | `wine` 酒肆 | `cooking_brew`, `singing`, `drumming` | 好感請客＋練習入口 | 櫃檯酒甕區、請客桌互動點、酒水庫存條 |
| 3 | `opera` 戲樓 | `singing`, `flute`, `drumming`, `puppetry`, `sword_dance` | 觀戲雅集＋練習入口 | 戲台正中、雅座互動點、入場票價條 |
| 4 | `teahouse` 茶樓 | `music_tea`, `tea_roast`, `chess_art`, `riddles` | 八卦／對弈＋練習入口 | 二樓雅座、棋桌茶席點、茶點標價條 |
| 5 | `jewelry` 飾品鋪 | `carving`, `seal_carving`, `appraisal` | 贈禮買賣＋練習入口 | 玉石櫃檯、雕琢互動點、飾品價格庫存條 |
| 6 | `merchant` 商行 | `trading`, `appraisal`, `street_stall` | 商隊委託＋行商入口 | 帳房掌櫃、批貨貨架、行商價格庫存條 |
| 7 | `bank` 錢莊 | `appraisal`, `trading` | 匯兌借貸＋鑑價入口 | 高櫃帳房、鑑價台互動點、匯率與額度條 |
| 8 | `armor` 防具鋪 | `smithing`, `spear_drill`, `staff` | 防具買賣＋操演入口 | 甲冑架旁、試穿修補點、防具價格庫存條 |
| 9 | `cloth` 布莊 | `weaving`, `dyeing`, `rope` | 商品買賣＋練習入口 | 織布機旁店員、布匹貨架、布價與庫存條 |
| 10 | `smithy` 鍛造鋪 | `smithing`, `dagger`, `spear_drill` | 軍械買賣＋練習入口 | 鐵砧火爐旁、打鐵互動點、軍械價格庫存條 |
| 11 | `carpentry` 木工坊 | `carpentry`, `woodcutting`, `carving`, `pottery` | 木作買賣＋練習入口 | 木工檯旁、機關雕刻點、器物價格庫存條 |
| 12 | `grocer` 雜貨鋪 | `trading`, `tofu`, `pickling`, `foraging`, `beekeeping`, `farming`, `fishing`, `hunting`, `street_stall` | 市集買賣＋練習入口 | 貨櫃掌櫃、特產貨架、特產價格庫存條 |
| 13 | `pharmacy` 藥鋪 | `herbal`, `decoction`, `foraging` | 丹藥買賣＋練習入口 | 藥櫃掌櫃、煎藥互動點、丹藥價格庫存條 |
| 14 | `clinic` 醫館 | `acupuncture`, `bonesetting`, `massage`, `midwife` | 問診調理＋練習入口 | 診桌大夫、針灸推拿床、診費標價條 |
| 15 | `cosmetic` 胭脂鋪 | `herbal`, `dyeing`, `painting` | 贈禮商店＋調香入口 | 妝台店員、禮盒挑選點、禮品價格庫存條 |
| 16 | `bookshop` 書坊 | `poetry`, `calligraphy`, `painting`, `divination`, `stargazing` | 文才練習＋典籍入口 | 書架旁書生、臨帖互動點、典籍價格條 |
| 17 | `storytell` 說書場 | `storytelling`, `riddles`, `puppetry` | 說書猜謎＋聲望入口 | 醒木高台、聽客長凳、賞錢打賞條 |
| 18 | `gamble` 博坊 | `wrestling`, `dagger`, `riddles` | 切磋彩頭＋押注入口 | 擂台／賭桌、彩頭互動點、籌碼額度條 |
| 19 | `bath` 澡堂 | `massage`, `decoction` | 疲勞恢復＋推拿入口 | 櫃檯掌櫃、浴池休息點、入場費標價條 |
| 20 | `carriage` 車馬行 | `ferrying`, `carpentry`, `horse_care` | 跨城車馬準備＋練習入口 | 馬車棚旁、租車互動點、車馬費標價條 |
| 21 | `stable` 馬廄 | `horse_care`, `archery` | 養馬練習＋馬料買賣入口 | 馬槽旁馬夫、相馬互動點、馬料價格庫存條 |
| 22 | `horsemarket` 馬市 | `horse_care`, `appraisal`, `trading` | 良駒買賣＋估價入口 | 圍欄馬販、試騎相馬點、馬匹價格庫存條 |
| 23 | `pawn` 當鋪 | `appraisal`, `trading` | 典當估價＋贖回入口 | 高櫃鐵柵、典當估價台、典當額度條 |
| 24 | `armory` 兵器鋪 | `smithing`, `archery`, `spear_drill`, `dagger`, `staff` | 兵器買賣＋試演入口 | 兵器陳列牆、試演木樁點、兵器價格庫存條 |

---

## 三、定案狀態與待裁決

1. **店名與清單**：已與《市井大街店面與道場命名方案》統一，**已定案為 24 間店**（以 `feat/life-proto-1204` / PR `#3086` 尚未併入 `master` 之 `shops.json` 實際 24 筆為準）。
2. **物價與庫存上限**：各店商品價格與每日補貨上限（`provisional`）待使用者裁決。
