<!-- doc_id: doc_spec_1722 -->
# 城市第一層 Q 頭小人互動規格書（市集區優先交付版）

> **對照規格**：`生活圈玩法總規格_G項.md`（`doc_spec_1709`，已裁定 12/22）、`生活圈武將個性表40位_J項.md`（`doc_spec_1710`，已裁定 12/22）、`生活圈四需求數學模型_D項.md`（`doc_spec_1713`，已裁定 12/22）、`生活圈抓取與丟擲相遇事件規格書.md`
> **配套 JSON 資料檔**：
> - 市集區優先版：`docs/遊戲規格文件/系統規格書/data/city-layer1-market-interactions.json`（40×3 被戳＋60 組市集相遇＋14 棟丟放＋12 表情）
> - 非市集四大分區擴充版：`docs/遊戲規格文件/系統規格書/data/city-layer1-other-zones-interactions.json`（`culture / craft / military / trade_civic` 60 組相遇：好友 15／宿敵 15／同僚 15／陌生 15，全句 `≤ 15` 字、宿敵 `canMediate: true, affinityDelta: 0`）
> - 兩檔皆已驗證 UTF-8 無 BOM，落地時可由程式組接入本地台詞庫，不直接修改 `assets/`。
> **性質**：定義 2.5D 俯視分區地圖第一層「不用進店即可互動」的圓形 Q 頭小人互動規格（優先交付市集區）。

---

## 一、互動設計總覽

在第一層分區地圖上，玩家無須點進建築內部，即可直接對街上漫步的 Q 頭小人進行三種微互動：
1. **輕戳（Poke）**：點擊小人觸發彈跳動畫＋15 字內搞笑短台詞（40 位武將 × 3 句＝`120` 句）＋對應表情氣泡。
2. **自然相遇（Encounter）**：兩位 Q 頭小人在街上擦身或被玩家拉近時，自動展開 2 句一來一往微對話（**好友 15／宿敵 15／同僚 15／陌生 15，共 `60` 組**）；依 12/22 裁定，**宿敵相遇只鬥嘴、玩家可點「勸和」、絕不扣好感**。
3. **抓起丟到建築（Drag & Drop）**：把小人拎起來丟到 14 棟建築門口，依該建築與武將性格觸發 **3 種反應**（`like`／`neutral`／`funny_resist`，14 棟 × 3＝`42` 條）。

---

## 二、市集區優先覆蓋範圍（明早 9 點前優先落地）

JSON 內已標註 `zone: "market"` 供市集區優先讀取：
- **市集區核心建築（6 棟）**：市集廣場（`market_square`）、雜貨鋪（`general_store`）、酒肆（`tavern`）、茶肆（`teahouse`）、裁縫鋪（`tailor`）、藥房（`pharmacy`）。
- **其餘分區建築（8 棟，同步預備完成）**：書肆、學府、醫館、鐵匠鋪、木工坊、校場、渡口、祠堂。

---

## 三、JSON 結構契約（`city-layer1-market-interactions.json`）

```json
{
  "schemaVersion": "1.0.0",
  "zonePriority": "market",
  "counts": {
    "pokeHeroes": 40,
    "pokeLines": 120,
    "encounters": 60,
    "buildings": 14,
    "buildingReactions": 42,
    "emotions": 12
  },
  "pokeReactions": [ { "heroId": "liu_bei", "name": "劉備", "lines": ["...", "...", "..."], "defaultEmotion": "heart" } ],
  "encounters": {
    "friend":    [ { "id": "ENC_F01", "a": "劉備", "b": "關羽", "zone": "market", "lineA": "...", "lineB": "...", "emotion": "note" } ],
    "rival":     [ { "id": "ENC_R01", "a": "關羽", "b": "呂布", "zone": "market", "lineA": "...", "lineB": "...", "emotion": "anger", "canMediate": true, "affinityDelta": 0 } ],
    "colleague": [ ... ],
    "stranger":  [ ... ]
  },
  "buildingDrops": [ { "buildingId": "market_square", "name": "市集廣場", "zone": "market", "reactions": { "like": "...", "neutral": "...", "funny_resist": "..." } } ],
  "emotionTriggers": [ { "id": "heart", "name": "愛心", "trigger": "...", "cooldownSec": 10 } ]
}
```

---

## 四、12 種氣泡表情觸發總表

| # | ID | 表情名稱 | 觸發條件（對齊 D / G / J 項已裁定規則） |
|---:|---|---|---|
| 1 | `heart` | 愛心 | 被高好感（≥60）玩家輕戳、收到偏好禮品、或與結拜對象逛街 |
| 2 | `anger` | 怒火 | 與宿敵街頭相遇鬥嘴（不扣好感，可勸和）、或連續被連戳 ≥5 次 |
| 3 | `sweat` | 汗滴 | 被丟到 J 項「討厭地點」門口、或被抓起懸空超過 3 秒 |
| 4 | `exclamation` | 驚嘆號 | 剛進入第一層發現限時 NPC 事件（H 項）或歷史事件（I 項） |
| 5 | `question` | 問號 | 與陌生武將首次街頭擦身、或在市集看到沒見過的跨城特產 |
| 6 | `note` | 音符 | 心情為「愉快／絕佳」、經過樂坊／酒肆、或完成小遊戲好成績 |
| 7 | `sleep` | 睡覺 | D 項「精力 < 20」打瞌睡、或夜間時段準備回民居休息 |
| 8 | `tears` | 眼淚 | 訓練／切磋失利、買不到最後一份特產、或被搞笑吐槽落敗 |
| 9 | `star_eyes` | 星星眼 | 看到珍稀特產、節慶（K 項）開幕煙火、或崇拜對象路過 |
| 10 | `dizzy` | 暈眩 | 被玩家抓起來左右猛晃超過 2 秒、或在酒肆喝太多 |
| 11 | `hungry` | 肚子餓 | D 項「飽食 < 20」自動尋路往酒肆／市集找吃的 |
| 12 | `coin` | 銅錢 | 市集掛單成交入帳、撿到路邊碎銀、或談成跨城特產差價 |

---

## 五、落地與效能備忘

- 全數台詞遵循 O 項 12/22 裁定：**走本地台詞庫，不呼叫線上 LLM 生成**，確保第一層戳點零延遲、零 API 成本。
- 所有單句均經腳本強制驗證 `length <= 15`（中文全形字元），確保 Q 頭小人上方氣泡單行不爆框。
