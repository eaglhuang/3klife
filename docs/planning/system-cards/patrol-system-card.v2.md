# 系統卡：任務出巡（v2）

- **一句話說明這個系統**：單一任務入口整合國內治理、征戰與出巡三類；出巡讓多名武將組隊離城遠行（最長四季），每站觸發事件並帶回特產、情報與出巡日記。
- **主規格**：`docs/planning/patrol-city-stations-20cities.v2.md`（20 城漢代特產、關卡地形、當地名將／名士與生年檢核）
- **程式在哪**：未查（待總 PM／程式補主要任務頁與派遣結算檔案）
- **製作人決定**（皆附決策帳本編號，暫未查到者標 `待補編號`）：
  - [待補編號] 任務只有一個入口，分「國內治理、征戰、出巡」三類。
  - [待補編號] 原本的「派人出去」按鈕拿掉。
  - [待補編號] 完美盲盒只限制出現次數。
  - [待補編號] 太守和屬下不能再接內政任務。
  - [待補編號] 出巡為多人組隊、真的離開本城、每一站都有事件、最長一年四季、走完才回來。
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
  - 非漢末禁用詞來源確認：辣椒／花生／紅包／銀票／鏢局／燈會／煞車／馬蹄鐵／轎子係依總 PM 審查信提醒，**「茶館」因遊戲內已有該地點，移至此欄待製作人確認是否禁用（暫不改既有文案）**。
  - 60 則路上事件之道具／數值影響總表是否實裝及幅度。
  - 12 張征戰任務卡的實際獎勵與成功機率。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 出巡最長幾季？→ 總入口 → 任務出巡卡「製作人決定」→ 一年四季。
  2. 征戰任務「夜探情」沒做成說什麼？→ 總入口 → 任務出巡卡 → `campaign-mission-cards-12full.v1.md` 第 11 張。
  3. 漢中 3 則路上事件在哪？→ 總入口 → 任務出巡卡 → `patrol-road-events-batch3-5cities.v1.md`。
