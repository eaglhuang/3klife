# 系統卡：武將養成（v1）

- **一句話說明這個系統**：涵蓋全 30 位名將五段覺醒、71 位成年女將生平改寫、史書出處查證、轉蛋閃電現身台詞與勁敵互動。
- **主規格**：`docs/planning/five-stage-awakening-6samples.v2.md`（五段覺醒定案基準，搭配三批共 30 位名將）
- **程式在哪**：未查（待總 PM／程式補覺醒與轉蛋現身台詞讀取檔）
- **製作人決定**：
  - [待補編號] 五段覺醒 30 位名將分批湊齊（6 樣張 v2＋第一批 8＋第二批 8 v2＋第三批 8＋addendum）。
  - [待補編號] 女將生平世界觀內改寫：71 位成年女將＋3 位未滿 18 暫緩（董白／夏侯氏／曹華保留舊文）。
  - [待補編號] 轉蛋閃電現身台詞：已有 `introLine` 的 6 位保留不重寫，只補缺漏 268 位（先交 30 位樣本）。
  - [待補編號] 史書出處絕不編造，查不到寫「待查」，故事敘述與正史原句嚴格分離。
- **補充文件**（什麼時候要看）：
  - `docs/planning/five-stage-awakening-batch1-8.v1.md`／`batch2-8.v2.md`／`batch3-8.v1.md`／`batch3-addendum.v1.md`：看 30 位五段覺醒與分身／復甦畫面區分時。
  - `data/planning/adult-female-generals-bio-71.v1.csv`：看全 71 位成年女將生平文案時。
  - `data/planning/top60-generals-history-sources.v1.csv`：看前 60 位名將正史書名／卷數／原文一句時。
  - `docs/planning/gacha-lightning-intro-30samples.v1.md`：看 30 位轉蛋閃電現身台詞樣本時。
  - `docs/planning/keen-eye-and-ageless-lord-spec.v2.md`：看慧眼識人與主公不老線索（不破梗）時。
- **關聯系統**：
  - **戰場**：五段覺醒大招演出與喊聲連回戰場卡。
  - **生活圈**：美女大會與年終頒獎歸於 **生活圈系統卡**（依 1258 決策本卡不寫兩份）。
  - **人際關係**：覺醒記憶碎片沿用既有 `FriendshipService`，不另建欄位。
- **已被取代（已過時）**：
  - `five-stage-awakening-6samples.v1.md` → `five-stage-awakening-6samples.v2.md`
  - `five-stage-awakening-batch2-8.v1.md` → `five-stage-awakening-batch2-8.v2.md`
  - `keen-eye-and-ageless-lord-spec.v1.md` → `keen-eye-and-ageless-lord-spec.v2.md`
  - `武將登場表.csv` → `武將登場表-v4.csv`
- **還沒決定**：
  - 五段覺醒第三批 addendum 之 5 個「通用名待定」候選招名挑選。
  - 轉蛋閃電現身 30 位樣本審過後是否補齊剩餘 238 位。
  - 覺醒記憶碎片 `childScrollChoiceLog` 存檔欄位待製作人核准。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 哪些女將暫緩改寫生平？→ 總入口 → 武將養成卡「製作人決定」→ 董白／夏侯氏／曹華。
  2. 趙雲／張郃／魏延分身畫面怎麼區分？→ 總入口 → 武將養成卡 → `five-stage-awakening-batch3-addendum.v1.md`。
  3. 諸葛亮正史出處一句在哪？→ 總入口 → 武將養成卡 → `top60-generals-history-sources.v1.csv`。
