# 系統卡：任務出巡（v2）

- **一句話說明這個系統**：單一任務入口整合國內治理、征戰與出巡三類；出巡讓多名武將組隊離城遠行（最長四季），每站觸發事件並帶回特產、情報與出巡日記。
- **主規格**：`docs/planning/patrol-city-stations-20cities.v2.md`（20 城漢代特產、關卡地形、當地名將／名士與生年檢核）
- **程式在哪**：未查（待總 PM／程式補主要任務頁與派遣結算檔案）
- **製作人決定**（皆附決策帳本編號）：
  - [D-440] 任務類只有三種：純內政任務、軍事外交任務、長途旅行大任務（新增派遣須先歸入其一，不另開頁）。
  - [D-441] 只留一個「任務」入口、三個分頁；「派人出去」拆掉分進前兩種；出巡變成長途旅行。
  - [D-442] 出巡最長一年四季；遠征類出征敵國，軍師可用場景戰法進攻。
  - [D-445] 太守和屬下不接內政任務，治理任務另派有空的人。
  - [D-447] 道具發放由企劃統一制定並登錄「道具製作統計表」，各組不自行決定來源與數量。
  - [D-448] 通行證入口留著不收，升級功能列為待做。
- **補充文件**（什麼時候要看）：
  - `docs/planning/patrol-road-events-9samples.v1.md`：看許昌／建業／武威 9 則基準樣本語感時。
  - `docs/planning/patrol-road-events-batch1-6cities.v2.md`：看成都／襄陽／洛陽／長安／鄴城／南皮 18 則事件時。
  - `docs/planning/patrol-road-events-batch2-6cities.v1.md`：看晉陽／薊城／北海／下邳／壽春／吳郡 18 則事件時。
  - `docs/planning/patrol-road-events-batch3-5cities.v1.md`：看柴桑／江陵／長沙／漢中／宛城 15 則事件時。
  - `docs/planning/patrol-diary-12full.v2.md`：看回城後寫入生活圈的 12 則第一人稱出巡日記時。
  - `docs/planning/campaign-mission-cards-12full.v1.md`：看 12 張征戰短任務卡（五欄＋笑點）時。
- **關聯系統**：
  - **人際關係**：路上事件影響同隊武將互動與 `FriendshipService` 交情。
  - **道具經濟**：產出情報與特產，出發消耗乾糧／銀兩（見 `item-distribution-loop-and-urgent28.v1.md`）。
  - **生活圈**：回程出巡日記顯示於生活圈。
  - **存檔**：新增出巡隊伍狀態／日記欄位須經製作人核准。
- **已被取代（已過時）**：
  - `patrol-system-card.v1.md` → `patrol-system-card.v2.md`
  - `patrol-city-stations-5samples.v1.md`、`patrol-city-stations-20cities.v1.md` → `patrol-city-stations-20cities.v2.md`
  - `patrol-road-events-batch1-6cities.v1.md` → `patrol-road-events-batch1-6cities.v2.md`
  - `patrol-diary-3samples.v1.md`、`patrol-diary-12full.v1.md` → `patrol-diary-12full.v2.md`
  - `campaign-mission-cards-4samples.v1.md` → `campaign-mission-cards-12full.v1.md`
- **還沒決定**：
  - 完美盲盒出現次數上限（待製作人確認數字）。
  - 「茶館」因遊戲內已有該地點，暫不改既有文案，待製作人確認。
  - 60 則路上事件之道具／數值影響總表是否實裝及幅度。
  - 12 張征戰任務卡的實際獎勵與成功機率。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 出巡最長幾季？→ 總入口 → 任務出巡卡「製作人決定」→ 一年四季（D-442）。
  2. 征戰任務「夜探情」沒做成說什麼？→ 總入口 → 任務出巡卡 → `campaign-mission-cards-12full.v1.md` 第 11 張。
  3. 漢中 3 則路上事件在哪？→ 總入口 → 任務出巡卡 → `patrol-road-events-batch3-5cities.v1.md`。
