# 系統卡：武將養成（v1）

- **一句話說明這個系統**：涵蓋全 30 位名將五段覺醒、71 位成年女將生平改寫、史書出處查證、轉蛋閃電現身台詞與坐騎／通用奧義名。
- **主規格**：`docs/planning/five-stage-awakening-6samples.v2.md`（五段覺醒定案基準，搭配三批共 30 位名將）
- **程式在哪**：未查（待總 PM／程式補覺醒與轉蛋現身台詞讀取檔）
- **製作人決定**（皆附決策帳本編號）：
  - [D-423] 每位武將五段覺醒（名將三招大招加兩被動），第五段全身冒火全螢幕攻擊；趙雲為分身（屬性一半、七進七出）。
  - [D-424][D-425] 每位武將有專屬覺醒道具（不可互通），交情與社交不給覺醒道具；一二階靠記憶碎片第一關任務拿。
  - [D-426][D-427] 歷史名將靠英魂升星；非歷史小孩給共用卷軸（雙親／師傅為名將者改給歷史戰役券）。
  - [D-428][D-429] 坐騎選 A（素馬 Q 萌）與 C（重甲），名馬不死；紀念名馬暫定「追風」（原型大震撼）。
  - [D-449] 剪影全遊戲只有一整套五尺寸，男女各一套透明背景，由同一載入函式取用。
  - [D-454] 借用典故奧義的武將改用 22 個通用招名，本人仍用典故名，效果不變。
  - [D-394] 全部武將照史實生年登錄（六同學例外），5 歲起可出現、15～16 歲才能招募與入學府。
- **補充文件**（什麼時候要看）：
  - `docs/planning/five-stage-awakening-batch1-8.v1.md`、`docs/planning/five-stage-awakening-batch2-8.v2.md`、`docs/planning/five-stage-awakening-batch3-8.v1.md`、`docs/planning/five-stage-awakening-batch3-addendum.v1.md`：看 30 位五段覺醒與分身／復甦畫面區分時。
  - `data/planning/adult-female-generals-bio-71.v1.csv`：看全 71 位成年女將生平文案時。
  - `data/planning/top60-generals-history-sources.v1.csv`：看前 60 位名將正史書名／卷數／原文一句時。
  - `docs/planning/gacha-lightning-intro-30samples.v1.md`：看 30 位轉蛋閃電現身台詞樣本時。
  - `docs/planning/keen-eye-and-ageless-lord-spec.v2.md`：看慧眼識人與主公不老線索（不破梗）時。
- **關聯系統**：
  - **戰場**：五段覺醒大招演出與喊聲連回戰場卡。
  - **生活圈**：美女大會與年終頒獎歸於 **生活圈系統卡**（本卡不寫兩份）。
  - **人際關係**：覺醒記憶碎片沿用既有 `FriendshipService`，不另建欄位。
- **已被取代（已過時）**：
  - `five-stage-awakening-6samples.v1.md` → `five-stage-awakening-6samples.v2.md`
  - `five-stage-awakening-batch2-8.v1.md` → `five-stage-awakening-batch2-8.v2.md`
  - `keen-eye-and-ageless-lord-spec.v1.md` → `keen-eye-and-ageless-lord-spec.v2.md`
  - `武將登場表.csv` → `武將登場表-v4.csv`
- **還沒決定**：
  - 轉蛋閃電現身 30 位樣本審過後是否補齊剩餘 238 位。
  - 覺醒記憶碎片 `childScrollChoiceLog` 存檔欄位待製作人核准。
  - 武將賽馬大賽放哪個系統、名馬交配後代構想（D-428、D-429）。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 借用典故奧義的武將用什麼招名？→ 總入口 → 武將養成卡「製作人決定」→ 22 個通用招名（D-454）。
  2. 趙雲／張郃／魏延分身畫面怎麼區分？→ 總入口 → 武將養成卡 → `five-stage-awakening-batch3-addendum.v1.md`。
  3. 諸葛亮正史出處一句在哪？→ 總入口 → 武將養成卡 → `top60-generals-history-sources.v1.csv`。
