# Q版生活技能與生活白因子同好相性規格書（分片索引） — 13 升級小成就卡與作品

> 這是 `Q版生活技能與生活白因子同好相性規格書.md` 的「13 升級小成就卡與作品」分片。完整索引見上層索引檔。

## 13 升級小成就卡與作品（使用者裁決 2026-11-29；任務卡 PROG-2-10350）

> **一句話**：練到升級要有爽感——跳一張短短的小成就卡，同時做出一件作品；作品能收、能送、能放進圖鑑。
> **共用框架**：獎勵（`doc_spec_1186`，發作品）、物品庫存（`doc_spec_1184`，存作品）、收藏／圖鑑（COL，`doc_spec_1182` 第 9 套，契約 `collection-def.v1`）、台詞（`doc_spec_0640`）。本節只寫生活技能這一側的規則與資料，不改框架本文。
> **範圍**：每位武將（含主角）都能練；技能總數未來會到 20～50 項以上，本節與資料**不寫死 6 項**，目前 6 項只是第一批。畫面（成就卡的繪製）由生活技能畫面卡負責，本節只定規則與資料。

### 13.1 資料驅動：新增技能只加 JSON

- 技能清單以 `life-skills-config.json` 的 `skills[]` 為準；作品表在 `life-skill-works.json`，用技能 `id` 對上。
- 新增一項技能＝①在 `life-skills-config.json` 加技能；②在 `life-skill-works.json` 的 `skills` 加同 id 一筆（`category`、`tags`、4 階 `works`）。不改程式。
- `category`（作品分類）定義在 `categories`：目前 6 類 `craft` 器物、`food` 酒菜、`catch` 魚獲、`scroll` 字畫棋譜、`remedy` 藥方、`melody` 曲譜茶品。新分類只加 JSON。
- `tags`：技能標籤（例 `tag_wine`、`tag_music`），沿用 `life-profile.json` 的 `likes` 標籤，用於「喜好對口」；每件作品也有自己的 `tags`。
- **fail-fast**：載入時若 config 有技能卻缺作品表、`category` 不存在、階數不是 4、作品 id 重複、作品技能不在 config，一律丟錯，不補預設。

### 13.2 升級小成就卡（Lv2～Lv5）

1. 觸發：技能升到 Lv2、Lv3、Lv4、Lv5（Lv1 入門不跳卡）。作品階 `tier` 對應：Lv2→1、Lv3→2、Lv4→3、Lv5→4（`tierByLevel`）。
2. 內容：武將 Q 頭＋技能名＋「Lv?」＋一句白話台詞＋作品名。全卡不超過 3 行。
3. **短、不擋操作**：卡片浮在角落，約 1.8 秒（`toastSec`）自動淡出，不暫停時間、不吃點擊；點一下可收進「作品」清單。
4. **合併顯示**：2.5 秒內（`mergeWindowSec`）同時升多項（同一武將或多位武將）合併成一張卡，列出「3 項技能升級」，各項一行，最多顯示 3 行，其餘寫「還有 N 項」。
5. 台詞走台詞系統，key：`life.skill.card.lv2`～`lv5`（預設文字例：Lv2「上手了，有點意思。」、Lv3「手感對了，做出一件像樣的。」、Lv4「這件，拿得出手了。」、Lv5「這輩子最滿意的一件。」）；合併卡標題 `life.skill.card.multi`「同時進步了 {n} 項」。主角用主角版台詞，不寫現代梗外洩。

### 13.3 作品

- **每次升級產出一件作品**（Lv2～Lv5 各一，共 4 階）。第一批 6 技能 × 4 階：

| 技能（分類） | Lv2 粗製 | Lv3 良品 | Lv4 精品 | Lv5 極品 |
|---|---|---|---|---|
| 鍛造（刀劍） | 粗鐵短刀 | 百鍊鋼劍 | 寒光寶劍 | 龍紋名劍 |
| 釀酒烹飪（酒菜） | 家常小菜 | 農家濁酒 | 鮮香烤肉 | 陳年佳釀 |
| 垂釣（魚獲） | 小溪鯽魚 | 肥美鯉魚 | 河中大鱸 | 傳說金鱗魚 |
| 弈棋書畫（字畫棋譜） | 隨手小畫 | 手抄棋譜 | 山水字畫 | 傳世棋譜 |
| 岐黃採藥（藥方） | 草藥小包 | 安神方 | 養氣藥方 | 回春秘方 |
| 音律茶道（曲譜茶品） | 清茶一盞 | 小調曲譜 | 雅韻茶品 | 絕響名曲 |

- **品質隨等級**：`qualityNames`＝粗製、良品、精品、極品；品質只影響送禮加成與圖鑑稀有度，**不給戰場數值**（作品是生活層禮物，不碰戰場核心規則）。
- **名將專屬作品名**：`signature[]`（武將、技能、階、名稱）覆蓋該階預設名，例：張飛釀酒 Lv5「燕人醉倒缸」、諸葛亮弈棋書畫 Lv5「八陣圖譜」、華佗岐黃 Lv5「麻沸散秘方」。專屬作品也走同一個作品 id 規則（`work_<skill>_<tier>` 加武將後綴），圖鑑另算一格。
- 未列名的武將與主角用預設名；之後可逐位補 `signature`，只加 JSON。

### 13.4 走共用框架（不另造一套）

| 動作 | 走哪個框架 | 做法 |
|---|---|---|
| 升級發作品 | 獎勵 `reward-bundle.v1` | 一包 `effects:[{kind:"item", itemId, amount:1}]`，演出綁定「小成就卡」 |
| 作品存放 | 物品庫存 `item-def.v1` | `itemTemplate`：`kind:"treasure"`、`category:"作品"`、`stack.mode:"unique"`（每件獨立）、`bind:"none"`，可送人、可進收藏 |
| 收進圖鑑 | 收藏 COL `collection-def.v1` | `collectionId:"life_works"`，條目＝作品 id，範圍全域；已收件數走 `collection.*` API；達標階梯另列（暫定：集滿一技能 4 階給獎勵） |
| 台詞 | 台詞系統 | key 見 13.2、13.5 |

單機版：作品存檔與庫存走本機 adapter，與伺服器 API 同介面。

### 13.5 送人與收藏

- **送人**：把作品送給另一位武將（吃互動額度，數值 PM 暫定走既有互動額度），增加**友誼／好感**，基本值依階 `giftFriendship`＝[2, 4, 7, 12]。
- **喜好對口加倍**：收禮者 `life-profile.json` 的 `likes` 含作品 `tags` 任一項，×`giftLikeTagMul`（2）；收禮者本身對這項技能是愛好（`hobby`），再 ×`giftHobbyMul`（2）。兩者可疊（最多 ×4）。收禮者 `dislikes` 含該標籤則不加成（只給基本值的一半，向下取整）。
- 收禮台詞 key：`life.skill.gift.like`「欸，這個我喜歡！」、`life.skill.gift.plain`「謝啦，我收下了。」。
- **收藏**：作品在庫存詳情有「收進圖鑑」，收進後該條目點亮；同一作品 id 第二件只能送人或留著，不重複算圖鑑。送出後不影響已點亮的條目。

### 13.6 資料

- `life-skill-works.json`（fail-fast）：`schema`、`tierByLevel`、`qualityNames[4]`、`giftFriendship[4]`、`giftHobbyMul`、`giftLikeTagMul`、`mergeWindowSec`、`toastSec`、`itemTemplate`、`collectionId`、`categories{}`、`skills{ [skillId]: { category, tags[], works[4]{ tier, id, name, tags[] } } }`、`signature[]`。
- 文案白話；不出現「AI」「系統」「血統」「遺傳」。作品名與台詞走 i18n 四語系（key：`life.work.<作品id>`），畫面不寫死。

### 13.7 驗收

| 編號 | 項目 |
|---|---|
| TC-LIFE-08 | 資料驅動：config 每項技能都有 4 階作品表、category 存在、作品 id 唯一、無多餘技能；缺漏載入即丟錯 |
| TC-LIFE-09 | Lv2～Lv5 對應 tier1～4；品質名 4 個；送禮友誼隨階遞增；對口、愛好倍率 |
| TC-LIFE-10 | 名將專屬作品名：武將與技能存在、階合法、不重複 |
| TC-LIFE-11 | 作品進庫存為單件獨立（unique），進收藏用 `life_works`；重複 id 不重複算圖鑑 |
| TC-LIFE-12 | 作品資料與台詞不出現「AI」「系統」「血統」「遺傳」 |
| TC-LIFE-13 | 小成就卡：約 1.8 秒淡出不擋操作；2.5 秒內多項升級合併一張，最多 3 行＋「還有 N 項」（畫面卡驗收） |
