# 學府怪答案與童言圖鑑規格書（分片索引） — 6–12 畢業異想、家族密談、資料與存檔、文案紅線、題庫、驗收 TC-WHM、待決

> 這是 `學府怪答案與童言圖鑑規格書.md` 的「6–12 畢業異想、家族密談、資料與存檔、文案紅線、題庫、驗收 TC-WHM、待決」分片。完整索引見 `docs/遊戲規格文件/系統規格書/學府怪答案與童言圖鑑規格書.md`。

## 6. 畢業隱藏白因子「異想」

- 畢業（第 36 回合結業）時判定：**三年累計怪考卷 ≥ 2 份**（`minPapers`）**且命紋已到第二段**（`beastStage ≥ 2`，6A.4）→ 解鎖 `whimsy_thought`，**1★**。
- 資料格式沿用 3.1：`{ "color": "white", "key": "whimsy_thought", "stars": 1, "from": "<孩子 id>", "gen": 1 }`。
- 佔 6 格因子欄位之一：**可汰換、可再傳承**（照一般白因子規則，格滿時選汰換）。
- 只解鎖一次（`whimsy.factorUnlocked`）。
- **戰場效果：暫定，需戰場專家確認**。依戰場專家審查改為「**該武將第一次施放戰法時 TP 消耗 −1（最低 1）**」（暫定，需實測戰法 TP 費用分布）。理由：玩家戰法走 TP、沒有玩家側冷卻，−3% 取整後為零。只對第一次施放戰法生效，不影響奧義；戰場核心規則不在本書自裁。資料見 `academy-whimsy-config.json` `whimsyFactor.battleEffect`。

## 7. 後期：家族密談

- 條件（暫定，全部成立）：童言圖鑑收集度 ≥ 60%（15 題中 9 題）、孩子是第二代、畢業評級 ≥ B。
- 解鎖後觸發事件 `family.talk.unlocked`：兩代一起坐下來「密談」，接神階第 5 段真相主線（`spirit.truth.revealed`，見 `doc_spec_1495` 13A.4）。
- 密談內容由劇情框架負責；本書只定義解鎖條件與事件名。武將仍不起疑世界，破例只限神階第 5 段。

## 8. 資料與存檔

`assets/resources/data/academy-whimsy-config.json`（缺欄位、型別錯、題目重複一律 **fail-fast** 丟錯，不退回預設）：

```json
{
  "schemaVersion": 1,
  "collectionId": "collection.childWhimsy",
  "assessmentRounds": [6, 12, 18, 24, 30],
  "yearLength": 12, "burstRounds": [13, 25],
  "trigger": { "base": 0.15, "selfRaisedBonus": 0.08, "resonanceStepPct": 20, "resonanceStepBonus": 0.03, "resonanceBonusCap": 0.15, "pMin": 0.05, "pMax": 0.6 },
  "choices": { "scold": { "academicExp": 3 }, "keep": { "mentorBond": 3, "secretHintWeightDelta": 10 } },
  "insight": { "perPaperBonus": 0.03, "cap": 0.06 },
  "secretHintWeightCap": 20, "burstBonusCap": 0.25, "duplicateAcademicExp": 2,
  "whimsyFactor": { "key": "whimsy_thought", "color": "white", "stars": 1, "minPapers": 2, "minBeastStage": 2 },
  "familyTalk": { "collectionRatio": 0.6, "minGraduationGrade": "B", "requireSecondGen": true, "unlockEvent": "family.talk.unlocked" },
  "sageMentors": ["zhuge-liang", "pang-tong", "guo-jia", "xu-shu", "xun-yu", "sima-yi"],
  "categories": {}, "entries": [], "texts": {}
}
```

學員存檔新增：

```
whimsy: { answers: [{ entryId, round, choice: 'scold'|'keep' }], keptCount, factorUnlocked, pending?: { entryId, round }, secretHintBoost? }
```

- `keptCount`＝選「默默收下」的次數；怪考卷總份數＝`answers.length`。
- 單機版與網路版走同一介面（COL 的 `collection.unlock` 走本機 adapter）。
- 程式：`AcademyWhimsy.ts`（規則）、`AcademyWhimsyPaperView.ts`（彈窗 ViewState，排布全用 0～1 錨點比例，不寫死像素，保留直式彈性）。

## 9. 文案紅線

- 玩家看得到的文字**不出現**「AI」「系統」「血統」「遺傳」；引導官稱「**阿米**」。
- 怪答案可以有現代梗（孩子說溜嘴：發光的長方形方塊、長大要當網紅），**大人只困惑、不解釋**。
- 台詞白話、輕鬆，不寫文言文，不寫悲劇。
- 世界觀短篇第 14 篇的「血統：怪答案越多…」已改為「家學／傳承：…」。
- 文字目前放在設定檔 `texts`／`entries`；上 i18n 四語系屬後續卡。

## 10. 題庫（15 題）

| 類別 | 題 id | 孩子寫的（摘要） |
| --- | --- | --- |
| 器物幻象 | `whm_obj_01` | 發光的長方形方塊，滑一滑有很多人講話 |
| | `whm_obj_02` | 不用馬、自己會跑的鐵盒子 |
| | `whm_obj_03` | 按牆上小塊塊整間就亮 |
| | `whm_obj_04` | 貼在耳朵上的薄板子，千里外也聽得到 |
| | `whm_obj_05` | 肚子裡坐滿人的大鐵鳥 |
| 古怪志向 | `whm_amb_01` | 我要當網紅 |
| | `whm_amb_02` | 我要當上班族，週末放假準時下班 |
| | `whm_amb_03` | 開直播賣燒餅 |
| | `whm_amb_04` | 當外送員，還要打五顆星 |
| | `whm_amb_05` | 睡到自然醒、領薪水、年終獎金 |
| 奇異算學 | `whm_mat_01` | 用 x 代表餅來解 |
| | `whm_mat_02` | 圓周率 3.14159 寫不完 |
| | `whm_mat_03` | 零：什麼都沒有但很重要 |
| | `whm_mat_04` | 速度乘時間等於距離，遲到就是跑太慢 |
| | `whm_mat_05` | 先算每分鐘發幾個，這叫效率 |

## 11. 驗收（TC-WHM）

| 編號 | 驗什麼 |
| --- | --- |
| TC-WHM-01 | 設定 fail-fast；15 題每類 5 題；玩家文字沒有紅線詞；引導官「阿米」 |
| TC-WHM-02 | 觸發機率公式各情境與上下夾限 |
| TC-WHM-03 | 擲骰確定性（讀檔不重抽）；只在考核回合；同孩子不抽重複題；頻率貼近 P |
| TC-WHM-04 | 二選一效果；兩者皆收錄；智者專屬台詞；重複題轉學業經驗；奧義權重上限與清零 |
| TC-WHM-05 | 靈光乍現每份 +3%、上限 6%、只算該學年；與相性、生活白因子合計受總上限 |
| TC-WHM-06 | 畢業「異想」解鎖條件與只解一次；家族密談條件；彈窗排布全在 0～1 比例內；存檔來回 |

測試檔：`tests/AcademyWhimsy.test.ts`。

## 12. 待使用者決定

| 編號 | 問題 | 建議 |
| --- | --- | --- |
| Q-WHM-1 | 司馬徽不在 `generals.json`：要補入這位武將當專屬智者嗎？ | **已裁決（使用者 2026-11-29）**：不補進武將資料，改為學府專屬 NPC 導師（見第 3 章） |
| Q-WHM-2 | 爆發加成總上限 +0.25 是否合適？ | **PM 定案**：+0.25 |
| Q-WHM-3 | 「異想」1★ 戰場效果要什麼？（戰場專家確認） | 已依戰場專家審查改採「首次施放戰法 TP −1（暫定，需實測）」 |

已知待整併：神秘圖鑑總規格書第 2 章童言頁寫「8 條、師徒情誼 +1」，以本書（15 題、+3）為準，下次整併時改指向本書。
