# Q版生活系統規格書（分片索引） — 6 主角互動

> 這是 `Q版生活系統規格書.md` 的「6 主角互動」分片。完整索引見 `docs/遊戲規格文件/系統規格書/Q版生活系統規格書.md`。

## 6. 主角互動

互動入口：點武將 Q 頭 → 彈出一個圍著頭的小圓形選單（半徑 0.9 H、按鈕 ≥ 44 像素，拇指易按）：搭話、送禮、邀約、切磋、（搶物品）、（偷聽＝點符號）。

所有互動走友誼框架（`FriendshipService.add(generalId, delta, reason)`，伺服器權威），行為代號用 `life_` 前綴，數值先暫定，**新行為要在實作卡時補進 `friendship-action-weights.json`**。心情值（−50～+50）與羈絆點數（`bondPoints`）由生活層另管，同樣走 API。

### 6.0 互動成本：每季免費次數（使用者 11/28 裁決）

| 項目 | 規則 |
|---|---|
| 免費 | 每季（**遊戲內一季**，換季時重置，見 QSOC-01 4.4.1；與真實日、生活時鐘轉一圈都無關）**6 次**免費互動（搭話、送禮、邀約、切磋、搶物品、偷聽都算；只看不算）|
| 超過 | 用完可花**銀兩**買額外次數：第 7 次 5 兩，之後每次 +2 兩，單次上限 15 兩，每季最多買 12 次 |
| 框架 | 商店框架（SHP）商品 `life_extra_interaction`，銀兩＝家族私房（不是金）；詳細規則與資料檔見 QSOC-01 4.4.1 |
| 與季上限 | 友誼框架的「每武將每季次數上限」照舊；被季上限擋下的互動不扣次數、不收銀兩 |
| 抓起放下 | 抓放本身不扣；放到另一位武將身上且友誼有變動才扣 1 次（6.8.4）|
| 被動事件 | 武將主動找你、追逐小劇場後續、歸還物品，不扣次數 |

### 6.1 搭話 `talk`

| 項目 | 規則 |
|---|---|
| 做法 | 點「搭話」→ 武將跳一句台詞泡（台詞系統，依性格、場景、心情、友誼、季節、世界事件）|
| 友誼 | `life_talk` +1（每武將每季最多 5 次，冷卻 0）；對 Playful 性格 ×1.5（沿用 dialogue 倍率）|
| 心情 | 對方 +2；若對方心情「不爽」且你不是友誼 ≥ +20，反而 −1 |
| 說溜嘴 | 有機率（`doc_spec_1348`）|

### 6.2 送禮 `gift`

| 項目 | 規則 |
|---|---|
| 做法 | 從物品庫存（ITM，背包）挑一件送出，走 `inventory.transfer`（背包 → 該武將個人背包）|
| 喜好比對 | 物品標籤對 `likes`／`dislikes`：喜歡 ×2、普通 ×1、討厭 ×−1.5 |
| 友誼 | `life_gift`：基礎 +3，按物品品質 +0～+8，乘喜好倍率，上限 +12；每武將每季 3 次，同一件物品冷卻 2 季 |
| 心情 | 喜歡 +8、普通 +3、討厭 −6 |
| 特殊 | 送**現代道具**：武將說「怪東西…」並可能說溜嘴（走 `doc_spec_1348`／`1350` 說溜嘴），友誼 +2 ～ +6 不乘喜好；送的道具「永久收進」該武將，圖鑑記錄「送過什麼」|
| 符號 | 禮盒符號飛向對方；收下後頭上冒愛心或問號 |
| 不可送 | 傳世名器、任務道具、綁定物品（物品框架的 `bound` 標記）|

### 6.3 邀約同行 `invite`

| 項目 | 規則 |
|---|---|
| 做法 | 點「邀約」→ 選擇「一起去 X」（可選主角目前所在場景的相鄰場景，或在場景切換 UI 選任何場景）|
| 接受率 | `0.4 + 友誼/100 + 心情/200 + 性格加成 − 被占用 × ∞`，被占用（OCC）者直接拒絕，說明占用理由 |
| 同行 | 武將頭上出現「同行」腳印符號，跟在主角視角焦點附近，最多 2 位同行者（手機畫面限制）|
| 效果 | 同行每過一個時段友誼 +2（`life_companion`，每季上限 +8）；到達目的地觸發該場景的雙人事件（拚酒、釣魚比賽、賞花…）|
| 羈絆 | 同行中發生的雙人事件可累積 `bondPoints`；`bondPoints` 達門檻接傭兵羈絆／結義規格 |
| 拒絕 | 友誼 −0（不扣），但該武將當季邀約冷卻 1 時段 |

### 6.4 切磋單挑 `duel`（使用者 11/28 裁決：有真實後果）

| 項目 | 規則 |
|---|---|
| 入口 | 任何場景都可以邀；在演武場、校場、兵營有加成（對方接受率 +20%、跳字特效加碼）。**資格過濾**：出征中、被擒、學府、陣亡者不能邀；輕傷者可應戰（接受率 −20%，頭上包頭符號）；重傷者拒絕邀約 |
| 做法 | 呼叫 QACT-01 單挑模組（純函式，回傳 `DuelResult`，含 `outcomeTier`）。主角方用「主角代理頭」，或指定一位家臣代打 |
| 勝負友誼 | 勝：對方友誼 +3，Brave 性格 +5（`life_duel_win`）；敗：友誼 +2（`life_duel_lose`，輸了還欣賞）；點到為止 +1；Wise 性格不愛打 ×0.5 |
| 心情 | 勝者 +6，敗者 −4（Brave 敗者不扣）|
| **後果** | 輸方進傷勢（輕傷／重傷），宿敵死鬥輸方走被擒；見 6.4.1（使用者本人裁決，已與戰場專家對齊（11/28 審查））|
| 次數 | 每武將每季 3 次；每次算 1 次季度互動（6.0）|
| 模式（使用者 11/28 裁決）| 邀約時玩家自選「點到為止」（QACT-01 4.2：血量 30% 收手＝`draw`，無後果）或「認真切磋」（打到 0，輸方進傷勢，**預設**）；演武場、校場、兵營的「點到為止」不計入被單挑 3 次上限 |

#### 6.4.1 傷勢與戰場影響（使用者本人 11/28 裁決；數值為 PM 暫定；已與戰場專家對齊（11/28 審查））

**核心原則**：重用現有傷勢，不新增數值系統。生活單挑的傷勢與戰場受傷（`doc_spec_0720` 的 WOUNDED 輕傷休養）是**同一個狀態**，同一人身上只會有一筆，**不疊加**。

| 項目 | 規則 |
|---|---|
| 輕傷 | 輸方進**輕傷**＝人員占用 `medical:injured`（`level=light`）；休養 **1 季**，屬性 **−10%**（乘算，走戰場既有 buff 乘算管線）；與 `doc_spec_0720` 的 WOUNDED 為同一狀態 |
| 重傷 | **連輸才進重傷**：輕傷尚未痊癒時再度在生活單挑落敗（暫定：同一人連續兩場落敗，或輕傷中落敗），升為 `level=severe`；休養暫定 **2 季**，屬性暫定 **−20%**；與輕傷**不疊加，取較重的那一個**（不會 −30%）；重傷也與 0720 的 WOUNDED 取較重者，不疊加 |
| 切磋上限 | 一般切磋（含點到為止）**永不致死，最重＝重傷**；點到為止收手＝`draw`，不受傷 |
| 死鬥 | **只有雙方為宿敵關係才會觸發死鬥**。死鬥輸方走**被擒處置**（`doc_spec_0021` §L，由擒獲方君主處置），**仍然不陣亡**；不是宿敵時不提供死鬥選項。**不存檔的小遊戲死鬥照舊**（模組只回 `ko`，不寫任何後果）|
| 結果分級 | QACT-01 回傳 `outcomeTier`：`draw`／`lightInjury`／`severeInjury`／`captured`（見 `doc_spec_1354` §4.2）；呼叫端依輸方目前傷勢與關係決定最終分級 |
| 誰受傷 | **主角不受傷，主角不死**：主角代理頭落敗只演出暈，不寫任何傷勢；指定家臣代打時，**由該家臣承擔傷勢**；對方為家臣時照常受傷 |
| 伺服器權威 | 單挑的**呈現在客戶端，傷勢結果由伺服器權威**：呼叫端把 `DuelResult` 送伺服器，經 API `occupancy.acquire(kind=medical, sub=injured)`（見 `doc_spec_1248`）寫入，冪等鍵 `duel:<seed>:<季>`；客戶端不直接寫傷勢；單機版走本機 adapter |
| 戰場影響 | **只透過傷勢旗標影響下一場的屬性**（輕傷 −10%、重傷 −20%，取較重者，不疊加）。**不改戰場 HP 與兵力**；兩套單挑規則（生活 Q 頭 `doc_spec_1354`／戰場 `doc_spec_0314`）各自獨立，門檻、回合數互不共用。**戰場 HP 不跨場持久**（每場開場滿血），所以生活單挑剩餘血量**不**換算成戰場開場 HP |
| 傷者出戰 | **輕傷、重傷都能出征與守城，只扣屬性**；`injured` **不放進出征互斥表**（見 `doc_spec_1248` §3）|
| 痊癒 | 休養期滿的季度推進時自動痊癒（傷在季末受傷，從**下一季**起算 1 季，不當季折算）；療傷：去醫館（`mkt_clinic`）看診，輕傷花 20 兩立即痊癒、重傷花 40 兩降為輕傷（暫定，商店框架 SHP）；醫官／華佗照 `doc_spec_0720` 可治 |
| 生活層效果 | 受傷期間改走醫館／自宅／溫泉的偏好（+30）；頭上包頭符號；重傷者拒絕單挑邀約 |
| 次數上限 | 每武將每季被單挑 3 次（見上表）；同一人當季最多被升級一次重傷 |
| 不外溢戰場獎懲 | 生活單挑**不產生**戰場斬將名聲、士氣、晉升、拒絕懲罰，也不計功業；唯一的戰場連結就是傷勢旗標 |
| 用詞 | 本書一律稱**精力（Vitality）**（`doc_spec_0397`、`doc_spec_0573`），不再用「體力」；生活單挑**不扣精力、不扣 HP 持久值**，後果只有傷勢旗標與友誼、心情 |
| 友誼附帶 | 把對方打成傷勢：對方非 Brave 性格友誼 −1（`life_duel_injure`）；之後你送藥或陪看診可補回（`life_visit_clinic` +2）|

### 6.5 搶走正在用的物品 `grab`（使用者原創；11/28 裁決後果看關係）

| 項目 | 規則（PM 暫定）|
|---|---|
| 標的 | 武將的「使用中物品」：資料 `props`（酒壺、書、釣竿、羽扇、武器…）。不是從背包偷，是畫面上他手上那一件（符號旁一個小圖示可點）|
| 做法 | 點使用中物品 → 確認「搶走」→ 判定 → 依關係走三種後果 |
| 判定 | 成功率 = `0.45 + (主角智力 − 對方智力)/100 + 友誼/200`，限 0.1～0.9；對方 `stubbornness` 高再 −10%（11/28 審查：原「機敏、警覺」不是現有屬性，暫以既有的智力代替，不新增屬性；主角智力取主角資料，家臣代打時取代打者）|
| 成功 | 物品**暫借**進主角背包（`inventory.transfer`，標記 `loanedFrom`），之後依下表後果走 |
| 失敗 | 被反制：友誼 −3，心情 −3，主角被「推開」演出（Q 頭彈開）|
| 追逐小劇場 | 成功搶到後有 **25% 機率**觸發：對方 Q 頭追著主角跑約 8 秒（動作系統 `run`、追逐跳字「站住！」），被追上就當場歸還（歸還後按下表關係結算），沒被追上則對方「算了」，物品照下表後果處理 |

**後果看關係（友誼值分三段）**

| 關係 | 反應 | 結算 |
|---|---|---|
| 好友（友誼 ≥ +20）| **笑笑搶回去**：對方哈哈笑著衝過來把東西拿回（物品自動 `transfer` 回對方），頭上「哈」符號＋星 | 友誼 +3（`life_grab_prank_laugh`）、心情 +3、羈絆點 +1 |
| 普通（−19～+19）| 「欸！還我！」要求歸還；主角 3 個時段內點「歸還」| 歸還：友誼 +1；逾時沒還：友誼 −6（`life_grab_overdue`）、心情 −8，需賠禮（送一件他喜歡的物品）才解除 |
| 關係差（友誼 ≤ −20）| **生氣**：吵架符號（閃電），物品立即強制要求歸還 | 友誼 −6（`life_grab_angry`）、心情 −8；該武將當季再被搶 ×2 扣分；對方 1 個時段內拒絕互動 |
| 摯友／結義 | 同「好友」，另外兩人一起大笑 | 羈絆點 +1（`bondPoints`）|
| 仇人 | 同「關係差」，直接吵架 | 友誼 −8 |

| 項目 | 規則 |
|---|---|
| 交換 | 對方（普通以上）可提「換你的東西」：主角挑一件等價物走 `transfer`，成交友誼 +2（`life_grab_swap`）|
| 禁止 | 傳世名器、任務綁定、他人已裝備的核心武裝、被占用中（出征、學府）的武將；主角府邸物不能搶 |
| 次數 | 每武將每季 2 次；同一件物品當季 1 次；每次算 1 次季度互動（6.0）|
| 神秘圖鑑 | 搶到的若是近現代道具，記入「近現代道具冊」且武將會說溜嘴（`doc_spec_1350`）|

### 6.6 點 Q 頭送東西觸發事件 `giftEvent`

送禮（6.2）時，若物品＋武將＋場景＋時段符合事件表（`life-gift-events.json`）就觸發事件，例如：

| 事件 | 條件 | 結果 |
|---|---|---|
| 張飛收到酒 | 張飛、物品 `酒`、酒館或兵營 | 拚酒小事件，友誼 +8，紅暈符號，勝者得獎勵 |
| 諸葛亮收到新書 | 諸葛亮、物品 `書`、藏書閣或草廬 | 學到一條技能註解（技能框架，小機率）|
| 呂布收到馬 | 呂布、物品 `馬`、馬廄 | 呂布高興跳（`jump`），友誼 +10；若為赤兔馬相關名駒走名駒事件任務 |
| 大喬收到胭脂 | 大喬、物品 `胭脂`、胭脂鋪或後花園 | 紅暈＋愛心，心情 +10 |
| 任何人收到現代道具 | 見 6.2 | 說溜嘴＋圖鑑 |

事件走任務框架（小事件單）＋獎勵框架（給獎）＋劇情演出（短對白泡）。

### 6.7 數值與資料檔

```json
{
  "schema": "life-friendship-actions.v1",
  "note": "實作時補進 friendship-action-weights.json；delta 為 PM 暫定",
  "actions": [
    { "actionId": "life_talk",            "tag": "dialogue",  "delta": 1,  "personalityAffected": true,  "perSeasonCap": 5, "cooldownSeasons": 0 },
    { "actionId": "life_gift",            "tag": "reward",    "delta": 3,  "personalityAffected": true,  "perSeasonCap": 3, "cooldownSeasons": 0 },
    { "actionId": "life_companion",       "tag": "bonding",   "delta": 2,  "personalityAffected": true,  "perSeasonCap": 4, "cooldownSeasons": 0 },
    { "actionId": "life_duel_win",        "tag": "combat",    "delta": 3,  "personalityAffected": true,  "perSeasonCap": 3, "cooldownSeasons": 0 },
    { "actionId": "life_duel_lose",       "tag": "combat",    "delta": 2,  "personalityAffected": true,  "perSeasonCap": 3, "cooldownSeasons": 0 },
    { "actionId": "life_grab_prank_laugh","tag": "bonding",   "delta": 3,  "personalityAffected": true,  "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_grab_angry",      "tag": "dialogue",  "delta": -6, "personalityAffected": true,  "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_duel_injure",     "tag": "combat",    "delta": -1, "personalityAffected": false, "perSeasonCap": 3, "cooldownSeasons": 0 },
    { "actionId": "life_visit_clinic",    "tag": "reward",    "delta": 2,  "personalityAffected": true,  "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_grab_swap",       "tag": "dialogue",  "delta": 2,  "personalityAffected": false, "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_grab_fail",       "tag": "dialogue",  "delta": -3, "personalityAffected": true,  "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_grab_overdue",    "tag": "dialogue",  "delta": -6, "personalityAffected": true,  "perSeasonCap": 1, "cooldownSeasons": 0 },
    { "actionId": "life_eavesdrop_caught","tag": "dialogue",  "delta": -2, "personalityAffected": false, "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_duel_draw",       "tag": "combat",    "delta": 1,  "personalityAffected": true,  "perSeasonCap": 3, "cooldownSeasons": 0 },
    { "actionId": "life_grab_return",     "tag": "dialogue",  "delta": 1,  "personalityAffected": true,  "perSeasonCap": 2, "cooldownSeasons": 0 },
    { "actionId": "life_grab_enemy",      "tag": "dialogue",  "delta": -8, "personalityAffected": true,  "perSeasonCap": 1, "cooldownSeasons": 0 }
  ]
}
```

> 數值落在現有 −30～+30 範圍；每季次數上限防刷。11/28 審查補欄：上表原缺 6.4 的「點到為止 +1」（`life_duel_draw`）、6.5 的「歸還 +1」（`life_grab_return`）、仇人「−8」（`life_grab_enemy`）三個行為代號；實作補進 `friendship-action-weights.json` 時，每筆還要帶該檔既有的 `label` 欄位（走 i18n key）。6.4 的「Wise 性格不愛打 ×0.5」目前**沒有**對應的 `personalityModifiers`（現有 Wise 只有 `admin`、`diplomacy`），實作時要在該檔補 `Wise.combat: 0.5`，該檔是全遊戲共用，補前請知會友誼框架負責人。

### 6.8 抓起放下 `pickPlace`（使用者 11/28 新點子；PM 暫定；延伸玩法見 6.9）

> 玩家「抓起」武將，放到不同建築看反應，或直接放到另一位武將身上讓兩人相遇聊天。本節是第 6 章第 7 種互動，是「看熱鬧」型玩法：低成本、愛心滿滿、反應有哏。

#### 6.8.1 操作

| 步驟 | 規則 |
|---|---|
| 抓起 | **長按 Q 頭 0.35 秒**（小於 0.35 秒仍是點開圓形選單）；手機拇指友善，感應半徑 ≥ 44 像素。抓起時武將腳離地、Q 頭放大 1.15 倍、地面留影子，手指離開前其作息暫停（`lifeClock` 凍結該武將，不丟時段）|
| 拖曳 | 跟著手指移動，頭上符號換成「被拎起」符號（`S_PICKED`，掙扎兩腳晃動）；拖到邊緣自動捲動場景；拖曳中可滑到場景切換鈕上方 0.6 秒換區（只在同一大圖切區，不跨大圖）|
| 熱區提示 | 拖到可放的建築熱區：建築外框亮起（亮度 +20%）；拖到另一位武將身上：目標武將 Q 頭亮圈＋雙方連線虛線；不可放的位置：紅色禁止符號＋手放開會彈回原處 |
| 放手 | 在熱區放手 → 傳送到該場景入口（`sceneEnter` 動畫 0.4 秒）→ 播反應（6.8.2）。在空地放手 → 原地落下站穩，不算放置。在非法位置放手 → 彈回抓起前位置，不扣次數、不冷卻 |
| 取消 | 拖回自己原位置、或按取消鈕（右下角，≥ 44 像素） |
| 高階機／低階機 | 抓起的 Q 頭走單一「拖曳層」節點（重用，不 new），拖曳中場景符號全降為靜態（手機記憶體優先）|

> 版面保留直式彈性：熱區、取消鈕走錨點與 `life-area-maps.json` 區域資料，不寫死橫式。

#### 6.8.2 放到建築：反應演出

放下後取該武將對該場景的**評價**，三級：`love`（喜歡）、`neutral`（普通）、`hate`（討厭），算法：

```
score = affinityScene[sceneId] ?? affinityTag 取該場景 tag 最大值   // 0～100，見 2.1
level = score >= 70 ? love : score <= 25 ? hate : neutral
```

| 評價 | 演出 | 後續 |
|---|---|---|
| `love` | 頭上「開心」符號（星＋哈）＋跳字台詞 1 句（走台詞框架 `pickplace_scene_love`）；Q 頭跳一下 | 該武將接下來 **1 個時段**留在該場景做原本活動（作息被覆寫），心情 +3 |
| `neutral` | 「？」符號，看一圈，台詞「嗯？來這裡做什麼」 | 原地待 1 個時段後回到正常作息，心情 ±0 |
| `hate` | 抱怨符號（汗＋怒氣），台詞抱怨；0.8 秒後**自己走回**原本所在場景（`run`＋跳字「我走了」），性格 `Brave` 加碼罵一句，`Loyal` 對主角不發怒只嘆氣 | 心情 −3；友誼不扣（只是被拎來拎去，主角是在玩）；**連續 3 次**被放進同一討厭場景，該武將 1 個時段拒絕被抓（頭上小「哼」）|
| 特殊 `prop` | 該場景有該武將專屬 `props`（如酒館酒罐）時，`love` 會自動拿起道具，順便觸發稀有舉止（5.8）機率 ×2 | 計入舉止簿 |
| 特殊 `event` | 場景有互動事件表（3.4 `events`）時，`love` 有 20% 機率直接觸發該場景事件（如酒館拼酒）| 走原事件流程，事件的次數與獎勵照該事件規則 |

**生活條件**：場景營業時段（`openSlots`）外放下，建築是關門的：武將站在門口，跳字「打烊了」，視為 `neutral`，且不留在場景（直接回原位）。場景人數已滿（`capacity`）時放下的武將擠在門口，跳字「滿了」，同樣視為 `neutral`。

#### 6.8.3 放到另一位武將身上：相遇聊天

放手對象是**另一位在場景中的武將 Q 頭**（需在同一大場景、在畫面中，不在占用）：

1. **兩人湊在一起**：被抓的武將落在目標旁（`pairSocket`），兩人 Q 頭各自轉頭面對對方（`faceTo`），頭上冒「驚訝」「！」。
2. **判定相遇類型**（取第一個符合的，由 `life-pickplace-meet.json` 定義，見 6.8.7）：夫妻／結緣中 → `couple`；友誼 ≥ +20 → `friend`；友誼 −19～+19 → `acquaint`；友誼 ≤ −20 → `rival`；宿敵／仇人 → `enemy`；雙方都是老友且同一勢力主君以下 → `sworn`（結義時為 `sworn` 加成）。
3. **聊天演出**：兩人中間掛雙人互動符號（5.5，單一元素、占 1 個符號名額）：`couple` 愛心；`friend` 大笑；`acquaint` 對話泡；`rival` 閃電吵架；`enemy` 吵架＋被主角拉開。演出約 6～8 秒，點擊可跳過。
4. **台詞**：走武將台詞共用框架（`dialogue.request`，不自己寫死）。請求參數：`speakerId`、`listenerId`、`topic: "pickplace_meet"`、`meetType`、**性別參數**（說話者性別、聽者性別，用於「兄台／姑娘／夫人」等稱呼與語尾）、`relationTags`（友誼段、是否結義／夫妻／宿敵、同勢力）、`favorability`（友誼值）、`mood`、`scene`（所在場景 id）、`season`、`worldEvent`。聊天 2～3 句交替，台詞由中台跨玩家快取＋遊戲端快取供應；**離線／AI 失敗時用 `life-pickplace-meet.json` 的備援罐頭句**（每 `meetType` ≥ 6 句，含男男、男女、女女、女男四種性別變體）。
5. **後果**：依 `meetType` 結算（下表）；友誼加值一律經 `FriendshipService.add`，伺服器權威。

| meetType | 友誼 | 心情 | 其他 |
|---|---|---|---|
| `couple` | +2（`life_pickplace_couple`）| 雙方 +4 | 羈絆點 +1（每季 1 次）|
| `friend` | +2（`life_pickplace_friend`）| 雙方 +3 | 小機率交換消息（情報 +1，走情報系統）|
| `acquaint` | +1（`life_pickplace_acquaint`）| 雙方 +1 | 初識者有 10% 機率「互相自我介紹」解鎖彼此名冊關係 |
| `rival` | −1（`life_pickplace_rival`）| 雙方 −3 | 主角可點「勸架」：友誼回 +1、心情 −0，需該武將 `stubbornness` < 70 |
| `enemy` | −2（`life_pickplace_enemy`）| 雙方 −5 | 宿敵觸發 `rivalBrawl` 小劇場（見第 10 章勾選項）|

**友誼防刷**：同一對武將（無序）每日（遊戲 1 季內的生活時鐘轉 1 圈為 1 日）只有**第 1 次**相遇加友誼；之後只有演出與台詞，不加友誼；每位武將每季因「被放到別人身上」獲得的友誼總量 ≤ +6（`perSeasonCap` 於 `life-friendship-actions.json` 設定）。

#### 6.8.4 次數與成本（建議，待確認）

| 項目 | 規則 |
|---|---|
| 抓放本身 | **不扣每季 6 次免費互動**（6.0），也不收銀兩：看熱鬧型玩法，應該能自由玩、不用算次數 |
| 相遇加好感 | 只有「放到另一位武將身上」且**友誼有變動**時，才算 1 次互動，從每季 6 次扣（用完可花銀兩買，規則同 6.0）；沒變動的（防刷後的第 2 次）不扣 |
| 為什麼這樣 | 抓放只改位置與心情，不產生永久數值；扣次數的是會永久加好感的那一步，避免用抓放洗好感，又不會讓玩家玩一玩被收費 |
| 被季上限擋下 | 不扣次數、不收銀兩（同 6.0）|
| 抓放冷卻 | 同一武將被抓起放下後 **15 秒（真實時間）** 內不可再被抓（頭上「暈」符號）；同一玩家 60 秒內最多抓 8 次；連續 10 次無效操作（彈回、空地放）暫停 30 秒 |

#### 6.8.5 不能抓的人與差異

| 對象 | 規則 |
|---|---|
| **被占用中的武將**（出征、學府、任務、閉關、待產；人員占用框架 OCC）| **不能抓**：長按沒反應，頭上短暫跳「忙」符號；不在畫面中的武將也不能被抓 |
| 主角自己 | 不能抓 |
| **家臣**（我方）| 完整支援：放建築有反應、放到別人有聊天、有加好感 |
| **本城訪客（他國武將，QENC-01）**| 可抓，但**只做演出，不加友誼、不改心情**；放到討厭場景不會「走回去」而是離開後 1 個時段不再出現；放到我方武將身上有聊天，台詞用 `acquaint`／`rival`（看勢力關係）|
| 他國君主、俘虜、病重、傷重 | 不能抓（傷者頭上「傷」符號；傷勢見 6.4.1）|
| 性別／年齡 | 0～4 歲幼童不能被抓（改「摸頭」，見 6.9.3；5～14 歲孩子可被抓放進私塾，見 6.9.5）；懷孕待產中不能抓 |
| 搶物品進行中、追逐小劇場中 | 暫停抓放，結算完才可抓 |
| 主角代理頭 | 不能抓（主角單挑落敗不寫傷勢的既有規則不變）|

#### 6.8.6 與生活層其他系統的關係

- **作息**：抓放是覆寫（`lifeClock` override），結束後回到 2.3 正常挑場景；覆寫最長 1 個時段，不改 `life-profile.json`。
- **神秘圖鑑**：把武將放到近現代主題場景（若有）不會觸發說溜嘴；偷聽仍照 5.7。
- **舉止簿**：放進愛好場景提高稀有舉止機率（見 6.8.2）。
- **存檔**：抓放結果（位置覆寫、友誼加減、次數）經伺服器 API；單機版走本機 adapter。位置覆寫只存在生活層暫態，不存檔。
- **情報**：被放到同場景的武將不洩漏情報，除非是 `friend` 相遇的 10% 交換消息。

#### 6.8.7 資料驅動（新增檔案，實作時補進 `life-friendship-actions.json`）

**`life-pickplace-scene-reactions.json`**（建築反應表）：

```json
{
  "schema": "life-pickplace-scene-reactions.v1",
  "thresholds": { "love": 70, "hate": 25 },
  "reactions": {
    "love":    { "symbol": "S_HAPPY",   "dialogueTopic": "pickplace_scene_love",    "stayslots": 1, "moodDelta": 3 },
    "neutral": { "symbol": "S_QUESTION","dialogueTopic": "pickplace_scene_neutral", "stayslots": 0, "moodDelta": 0 },
    "hate":    { "symbol": "S_COMPLAIN","dialogueTopic": "pickplace_scene_hate",    "stayslots": 0, "moodDelta": -3, "walkBack": true, "walkBackDelaySec": 0.8 }
  },
  "personalityVariants": { "Brave": "pickplace_scene_hate_brave", "Loyal": "pickplace_scene_hate_loyal" },
  "sceneOverrides": {
    "mkt_tavern": { "zhang_fei": "love", "zhuge_liang": "neutral" },
    "edu_library": { "zhang_fei": "hate" }
  },
  "propBonus": { "gestureChanceMul": 2.0 },
  "eventChanceOnLove": 0.2,
  "closedSceneAs": "neutral",
  "fullSceneAs": "neutral",
  "hateRepeatThreshold": 3
}
```

**`life-pickplace-meet.json`**（相遇台詞觸發條件與備援罐頭句）：

```json
{
  "schema": "life-pickplace-meet.v1",
  "meetTypes": [
    { "id": "couple",   "when": { "relation": ["spouse", "courting"] },            "symbol": "S_HEART",   "fd": 2,  "mood": 4,  "bond": 1 },
    { "id": "friend",   "when": { "friendshipMin": 20 },                            "symbol": "S_LAUGH",   "fd": 2,  "mood": 3,  "infoChance": 0.1 },
    { "id": "acquaint", "when": { "friendshipMin": -19, "friendshipMax": 19 },      "symbol": "S_TALK",    "fd": 1,  "mood": 1,  "introChance": 0.1 },
    { "id": "rival",    "when": { "friendshipMax": -20 },                          "symbol": "S_SPARK",   "fd": -1, "mood": -3, "peaceMaker": true },
    { "id": "enemy",    "when": { "relation": ["nemesis", "feud"] },               "symbol": "S_SPARK",   "fd": -2, "mood": -5 }
  ],
  "dailyPairCap": 1,
  "perGeneralSeasonFdCap": 6,
  "cooldownRealSec": 15,
  "dialogue": {
    "topic": "pickplace_meet",
    "params": ["speakerGender", "listenerGender", "relationTags", "favorability", "mood", "scene", "season", "worldEvent"],
    "fallbackLinesKeyPrefix": "life.pickplace.meet",
    "fallbackVariants": ["mm", "mf", "ff", "fm"],
    "fallbackLinesPerType": 6
  }
}
```

> 文字一律 i18n key（第 8 章規則），上例只用 id。`life_pickplace_*` 行為代號實作時補進 `friendship-action-weights.json`（各帶 `label`）；`perSeasonCap` 合計 ≤ 6。

#### 6.8.8 驗收

1. 長按 0.35 秒抓起、拖曳、放下，手機拇指單手可操作；短按仍開圓形選單。
2. 張飛放酒館 `love`（開心符號＋台詞＋留 1 時段），放藏書閣 `hate`（抱怨後走回）；諸葛亮反過來；`neutral` 走「？」演出。連放同一討厭場景 3 次後拒絕被抓。
3. 打烊、滿員場景放下都視為 `neutral`，不扣次數。
4. 放到另一位武將身上：夫妻（愛心）、好友（大笑）、普通（對話泡）、宿敵（吵架）各走一次；台詞經台詞框架，帶性別參數，離線備援四種性別變體都有。
5. 同一對武將同日第 2 次相遇不再加友誼；每武將每季因本玩法友誼總量 ≤ +6；15 秒冷卻、60 秒 8 次上限有效。
6. 被占用中武將、5 歲以下、傷重者、主角代理頭不能抓；他國訪客可抓但不加友誼。
7. 抓放本身不扣每季 6 次；放到武將身上且友誼有變動才扣 1 次；被季上限擋下不扣。
8. 所有友誼變動經 `FriendshipService.add`；客戶端不直接改值；重新登入後一致。

### 6.9 抓起放下延伸玩法 `pickPlaceExt`（使用者 11/28 本人勾選：6 項全做；數值由 PM 暫定，全放 JSON）

> 來源：6.8 原列 5 個延伸點子，使用者本人勾選全部要做，並新增「放小孩進私塾」「抓小偷給治安官」兩項。本節把「待使用者勾選」轉為正式規格。**只有規格，不含程式**；實作卡由總 PM 另開。

#### 6.9.0 六項總表與共用規則

| # | 代號 | 玩法 | 放下對象組合 | 接哪個既有框架 |
|---|---|---|---|---|
| 1 | `rivalBrawl` | 宿敵大吵：勸架或煽風 | 武將 → 宿敵武將（meetType `enemy`／`rival`）| FRD、6.4 單挑邀約 |
| 2 | `drinkContest` | 酒館拼酒小遊戲 | 武將 → 武將，或雙方都在酒館 | FRD、RWD（小）、舉止簿 |
| 3a | `pat` | 摸頭 | 成年武將 → 0～4 歲幼童 | FRD、幼年環境（`結緣生育輔助道具與幼年環境功能規格書`）|
| 3b | `matchmaker` | 媒人撮合 | 單身男 → 單身女（或反之）| 既有姻緣流程（FEM-03，11/26 裁決已併單一姻緣流程），**不另開流程** |
| 4 | `trainDrop` | 練兵場對練 | 武將 → `mil_arena`／`mil_barracks`／`mil_range` | SKL（小經驗）、FRD |
| 5 | `tutorEnroll` | 把小孩放到武將旁邊，機率加入其私塾 | 5～14 歲孩子 → 有開班的武將 | 武將私塾補習班（`doc_spec_1280`）、ITM（推薦卡）|
| 6 | `thiefCatch` | 把小偷放到治安武將旁邊，機率破案 | 小偷 NPC → 治安武將 | RWD、QST（治安巡查）、城池治安（`CITY-RIOT-01`）|

**共用規則（六項皆適用，6.8 的限制全部沿用）**

1. **判定順序**：放手後先判定 6.8.3 的 `meetType`／場景，再依下表「觸發條件」看是否進入延伸玩法；條件不符則退回 6.8 原本的相遇聊天或建築反應，不丟錯誤。
2. **友誼防刷（合併上限）**：6.8 基本相遇的「每武將每季 ≤ +6」不變；**延伸玩法另設合計每武將每季 ≤ +4**（`perGeneralSeasonFdCapExt`），兩者互不佔用，總上限 +10。同一對武將（無序）每日（生活時鐘轉 1 圈）對**同一種延伸玩法**只有第 1 次加友誼，之後只有演出與台詞。
3. **次數成本**：沿用 6.8.4——抓放本身不扣每季 6 次；只有「友誼有變動」的那一步才扣 1 次；被季上限擋下不扣。`pat`、`tutorEnroll`、`thiefCatch` 的結果不是武將間友誼，**不扣**每季 6 次，改用各自的每日／每季上限（見各項）。
4. **占用（OCC）**：延伸玩法**不新增占用類型、不寫占用**；被 OCC 占用中的武將不能抓、也不能當放下對象（6.8.5）。一切「停留／自動對練」都是 6.8.6 的 `lifeClock` 覆寫（最長 1 個時段）。出征、學府、閉關、待產者全數排除。
5. **伺服器權威**：所有友誼、經驗、獎勵、報名經伺服器 API，單機版走本機 adapter；客戶端只播演出。位置覆寫不存檔。
6. **台詞**：全部走台詞共用框架 `dialogue.request`，共用參數同 6.8.3（`speakerId`、`listenerId`、`relationTags`、`favorability`、`mood`、`scene`、`season`、`worldEvent`），**必帶性別參數**（`speakerGender`、`listenerGender`，用於稱呼與語尾；幼童與小偷也要帶性別）。離線備援罐頭句每個 `topic` ≥ 6 句，含 `mm／mf／ff／fm` 四種變體，進 `life-pickplace-ext.json` 的 `fallbackLinesKeyPrefix`（i18n key，不存中文字面）。
7. **性別與年齡一致性**：稱呼與演出以性別參數決定（例如「大叔／大姐」「小弟弟／小妹妹」），不寫死男性。懷孕待產、傷重者不能參與（6.8.5）。
8. **他國訪客**：只做演出，不加友誼、不給獎勵、不計報名；`thiefCatch` 若治安者是訪客則不成立（只有我方家臣可擔任）。

#### 6.9.1 宿敵大吵 `rivalBrawl`

| 項目 | 規則 |
|---|---|
| **觸發條件** | 6.8.3 判定為 `enemy`（宿敵／仇人）或 `rival` 且友誼 ≤ −30；雙方都在畫面、未被占用；`rivalBrawl` 當日該對尚未結算過 |
| **演出** | 兩人頭頂閃電連線（`S_SPARK`），Q 頭互推、對吼 4～6 秒；畫面下方出現兩顆大按鈕：**【勸架】**、**【煽風】**（≥ 44 像素，6 秒不點視為放任：吵完各自走開，友誼 −1、心情 −3，同 6.8.3 `rival`）|
| **勸架機率** | `p_calm = clamp(0.30 + 0.5 × (1 − (stubbornnessA + stubbornnessB) / 200) + 0.10 × avgFriendLevelToPlayer, 0.05, 0.90)`；`avgFriendLevelToPlayer` 為雙方對主角友誼級別平均（0～1，≥ +20 為 1）。成功：兩人友誼 **+1**（`life_pickplace_calm`）、心情 ±0、旁邊跳「謝了」；失敗：友誼 −1、心情 −3。任一方 `stubbornness` ≥ 90 勸架一律失敗（頭上「哼」）|
| **煽風機率** | `p_duel = clamp(0.30 + 0.004 × (stubbornnessA + stubbornnessB) / 2 + 0.20 × (任一方 Brave) − 0.20 × (任一方 Loyal 且對主角友誼 ≥ +40), 0.05, 0.90)`。成功：兩人說「來打！」，**只發出單挑邀約**，由 6.4 的接受率與流程接手（單挑的次數、傷勢、友誼規則全部照 6.4，本節不重複）；失敗：兩人瞪一眼各自走開。煽風本身友誼 −1（`life_pickplace_provoke`），**對雙方好感都扣**，不扣主角每季次數 |
| **上限** | 每對每日 1 次大吵結算；每季「煽風」最多 2 次（`provokeSeasonCap`）；勸架無季上限但加友誼受 6.9.0 合併上限；每次大吵冷卻同 6.8.4 的 15 秒 |
| **台詞** | `topic: "pickplace_brawl"`，子類 `brawl_calm`、`brawl_provoke`、`brawl_fail`；性別參數決定罵人用語強度（台詞框架出，不寫死）|
| **占用／友誼** | 不寫 OCC；友誼走 `FriendshipService.add`；煽風接 6.4 單挑時，輸方傷勢規則由 6.4.1 決定 |

#### 6.9.2 酒館拼酒小遊戲 `drinkContest`

| 項目 | 規則 |
|---|---|
| **觸發條件** | 場景為 `mkt_tavern`，且：①兩位武將**都被放進酒館**，或 ②一位在酒館、另一位被放到他身上；雙方皆成年（≥ 16 歲）、未被占用、不是「滴酒不沾」（`life-profile.json` 新增旗標 `abstain`，預設 false）、`mood` ≥ −20；酒館營業中、人數未滿 |
| **玩法** | 自動進入 5 拍節奏拼酒（約 12 秒）：每拍玩家點一次「乾杯」鈕，**點在節拍視窗內**＝替雙方加油，視窗外＝不加分；玩家可點任一方頭像「站台」，該方 `hits` 加權 ×1.5 |
| **勝負公式** | `drinkPower = 40 + 0.3 × vitality + 15 × likesWine − 10 × fatigueFlag + rand(0,10)`（`likesWine`＝`affinityTag.wine ≥ 70`）；`pWinA = clamp(0.5 + (drinkPowerA − drinkPowerB) / 200 + 0.05 × (hitsA − hitsB), 0.1, 0.9)`，亂數由 `seed` 決定可重現 |
| **結果** | 贏家：心情 +3，**雙方友誼 +2**（`life_pickplace_drink`，輸贏皆加，因為是一起喝）；輸家：頭上酒氣符號，心情 −2，並進入「微醺」旗標——下 1 個時段作息改去 `home_general` 睡覺（`lifeClock` 覆寫）；雙方都是 `likesWine` 時多 1 句專屬台詞，且**稀有舉止機率 ×2**（沿用 6.8.2 `propBonus`）|
| **上限** | 同一對每日 1 次；每武將每日最多參加 2 場（第 3 場說「喝不下了」）；每季每武將因拼酒獲得友誼 ≤ +4（含在 6.9.0 合併上限內）|
| **獎勵** | 無實體獎勵（只有友誼與舉止簿）；舉止簿觸發後照 5.8 規則 |
| **台詞** | `topic: "pickplace_drink"`，子類 `drink_win`、`drink_lose`、`drink_both_like`；參數加 `drinkResult`、`likesWine` |
| **占用／友誼** | 不寫 OCC；微醺只是生活層旗標；友誼成功扣 1 次每季互動（有友誼變動）|

#### 6.9.3 摸頭 `pat` 與 媒人撮合 `matchmaker`

**摸頭 `pat`**

| 項目 | 規則 |
|---|---|
| **觸發條件** | 被抓的是**成年**武將（≥ 16 歲、未被占用），放到 **0～4 歲幼童**身上或旁邊（幼童本身不能被抓，6.8.5）；幼童所在場景為 `home_nursery`、家宅、庭院或市井街道；幼童必須是我方家族／家臣子嗣或本城訪客的孩子 |
| **演出** | 大人蹲下（`crouch`），摸頭 2 秒，頭上愛心；幼童反應二選一：笑（拍手跳）或怕生（躲到家長身後）|
| **機率** | `p_like = clamp(0.50 + 0.004 × charm + 0.20 × isKin + 0.10 × hasOwnChild − 0.30 × (Brave 且 好戰 tag), 0.10, 0.95)`；`isKin`＝是該幼童的親人（父母／祖輩／兄姊）；`charm` 為魅力屬性（欄位名以 GeneralConfig 為準）|
| **結果** | `like`：幼童親近值 +1（`childCloseness`，幼年環境既有欄位；親人 ×2），大人心情 +2；`shy`：無加成，大人頭上汗滴「怎麼哭了」，不扣不加 |
| **家長感謝** | 若幼童家長武將在線：友誼 **+1**（`life_pickplace_pat_thanks`），**每家長每季 1 次**；家長對放置的大人（非親人）也友誼 +1，但不另算——只算家長對主角的 +1 |
| **上限** | 每幼童每日 1 次加親近、每季親近 ≤ +6（`patChildSeasonCap`）；家長感謝每季 1 次；不扣每季 6 次 |
| **台詞** | `topic: "pickplace_pat"`，子類 `pat_like`、`pat_shy`；性別參數＝大人性別＋幼童性別（「小弟弟／小妹妹」）；備援罐頭句含幼童稱呼變體 |
| **占用／友誼** | 不寫 OCC；占用中（待產、哺乳）的家長不能被抓，但仍可收到感謝（走信箱）|

**媒人撮合 `matchmaker`**

| 項目 | 規則 |
|---|---|
| **觸發條件** | 被抓的單身武將放到另一位單身異性武將身上（雙方皆成年、未婚、未被占用）；**資格判定一律呼叫既有結緣資格檢驗**（`結緣資格十一項排他檢驗與精力待產扣減狀態機規格書`＋血統／性別結緣條件 FEM-03），不在生活層重寫條件 |
| **演出** | 符合：兩人間出現「紅線」符號（`S_REDTHREAD`，占 1 個符號名額）＋雙方臉紅，並跳出按鈕**【去提親】**；不符合：只當一般相遇聊天（6.8.3，`acquaint`／`friend`），台詞用性別參數表達「只是朋友」之感，**不顯示紅線、不洩漏不符原因** |
| **接姻緣流程** | 點【去提親】＝打開既有「相親／結緣」單一姻緣流程，**預選這一對**，其後的資格確認、聘禮、受孕、待產全部照原流程與費用，**不另開流程、不新增結緣分支**。生活層只提供「入口＋加成」 |
| **加成** | 帶入既有媒人加權公式（11/22 裁決）的輸入欄位 `matchmakerBonus`（預設 +0.05；雙方友誼 ≥ +20 時 +0.10；雙方皆 `likes` 同一場景 tag 時 +0.03；總上限 +0.15），**不改公式本身** |
| **上限** | 每對每季 1 次紅線提示；每季全部撮合提示 ≤ 3 次（`matchmakerSeasonCap`）；已拒絕過同一對則該對本季不再出現；不扣每季 6 次（友誼不變）|
| **台詞** | `topic: "pickplace_matchmaker"`，子類 `match_ok`、`match_no`；性別參數必帶（男男／女女放到一起時一律走 `match_no`，台詞自然帶過，不指責）|
| **占用／友誼** | 不寫 OCC；提親後待產等占用由姻緣流程自行寫入；友誼本身不變 |

#### 6.9.4 練兵場對練 `trainDrop`

| 項目 | 規則 |
|---|---|
| **觸發條件** | 被抓的武將放進 `mil_arena`、`mil_barracks`、`mil_range`；該武將評價為 `love` 或 `neutral`（`hate` 者直接走 6.8.2 走回）；場景營業且未滿；非傷者（輕傷可對練但經驗減半，重傷不行）；**必須有對手**：放下時場景內有另一位武將，或同時放兩位 |
| **演出** | 兩人自動對練 1 個時段（生活層約 10 秒演出，可跳過）：交叉武器（S49）＋火花；主角不介入 |
| **機率與結果** | 無輸贏機率。結算：兩人各得「生活層訓練經驗」+（`trainExpBase` 2，上限為當日 NORMAL 官職經驗底數的 10%，`doc_spec` 官職經驗規格），並獲得一個**疲勞旗標**（`fatigueFlag`，只影響生活層 `mood −2` 並在下 1 時段 `drinkPower` −10，**不影響戰場、不影響任何數值**）；兩人友誼 +1（`life_pickplace_train`，雙方皆 ≥ 10 歲才加）；若其一是教官、另一是子嗣學員，經驗 ×1.5（取代，不疊加）|
| **上限** | 每武將每日經驗最多 1 次、每季 ≤ 6 次（`trainSeasonCap`）；每對每日友誼 1 次；每季每武將練兵友誼 ≤ +3；友誼有變動才扣 1 次每季 6 次 |
| **台詞** | `topic: "pickplace_train"`，子類 `train_start`、`train_end`、`train_tired`；性別參數必帶 |
| **占用／友誼** | 不寫 OCC（避免與出征／學府排程衝突）；占用中者不能被抓；經驗走 SKL 框架的「小量經驗」端點，不直接寫屬性 |

#### 6.9.5 把小孩放進武將私塾 `tutorEnroll`（使用者新增）

接 `武將私塾補習班系統規格書`（`doc_spec_1280`，shard-a 第 3、4 章）。

| 項目 | 規則 |
|---|---|
| **孩子資格** | 本節把 6.8.5 的「5 歲以下不能被抓」放寬為：**5～14 歲的孩子可被抓**（開蒙後），條件＝私塾學生資格（shard-a 3.2）：活著、非 `academy`／`expedition`／重傷、非外國敵對、未已在某私塾。0～4 歲仍不能被抓（走 6.9.3 摸頭）。**15 歲起進學府，不再適用**。孩子可為我方子嗣、家臣子嗣；本城訪客的孩子不適用 |
| **武將資格（被放到的對象）** | 必須是**已開班**的我方武將（shard-a 3.1，且該期班級未滿 `capacity`、未處於「休課」）。沒開班的武將：只有普通相遇聊天（6.8.3），台詞可帶一句「我沒開班」。他國 AI 的虛擬私塾**不適用**（避免玩家替他國招生）|
| **演出** | 孩子被放到老師身旁：老師彎腰看他、頭上「？」，翻看他的資質（簡短浮出資質小圖示）；成功時老師拍孩子的頭、頭上「歡迎」符號，孩子頭上出現小書包；失敗時老師搖頭、說「還沒到時候」，孩子被輕輕送回 |
| **成功機率** | `p_enroll = clamp(0.20 + 0.003 × teacherCharm + 0.15 × childTalentTag + 0.15 × isKinOfTeacher + 0.10 × (老師對主角友誼 ≥ +20) + 0.05 × (季節為開學季) − 0.20 × (班級容量剩 1 位), 0.05, 0.85)`；`childTalentTag`＝孩子有任一 ≥ 60 的專長屬性（0／1）；`isKinOfTeacher`＝老師的子嗣／親屬（0／1）|
| **成功後** | **不自動扣款、不直接入班**：發出一張「**試聽邀請**」，視同 shard-a 4.3 推薦卡的虛擬等價物（`ITEM_TUTOR_TRIAL`，不佔背包，當日未使用即消失）；玩家點【報名】才開啟既有報名／學費 escrow 彈窗（第 4 章原流程，學費照原價，**減免首期 20%**，`trialDiscount` 放 JSON）；點【不用】則作廢，不影響友誼。入班後的上課、教室、友誼推算、休課全部照 shard-a／shard-b 原規則 |
| **上限** | 每孩子每季最多被放 2 次（失敗 1 次後同老師本季不再試）；每位老師每季最多收 3 位「放進來」的學生（`tutorEnrollSeasonCap`）；每日全玩家最多 6 次抓小孩；不扣每季 6 次，**也不給友誼**（避免洗好感）；成功報名後老師對家長（主角）友誼 +1（`life_pickplace_enroll`），每老師每季 1 次，計入合併上限 |
| **台詞** | `topic: "pickplace_tutor"`，子類 `tutor_welcome`、`tutor_decline`、`kid_nervous`；參數加 `childAge`、`childGender`、`schoolLevel`（私塾級別）；孩子的話按年齡分短句與長句 |
| **占用／友誼** | 入班後上課占用 `tutorLearn`（OCC 既有類型，見 doc_spec_1280 第 10 章），由私塾系統寫入，不由生活層寫入；友誼同班同學推算走私塾友誼公式，不經 6.8 |

#### 6.9.6 把小偷放到治安武將旁邊 `thiefCatch`（使用者新增）

**(一) 小偷 NPC `npc_thief` 出現條件**

小偷不是名冊武將，是生活層的臨時**路人 NPC**（無友誼、無名冊、無性別以外的資料），不存檔，只存在於當季當日的場景。

| 條件 | 規則 |
|---|---|
| **地點** | 只在市井／市集類場景現身：`mkt_*`（街道、市集、客棧、酒館、商鋪）與 `gov_gate` 附近；不在宅邸、牢房、戰場 |
| **治安條件** | 依本城治安指數（`publicOrder`，城池治安規格書）：`ORDERLY（≥ 80）` 出現率 0%；`60～79` 每時段 2%；`UNREST（40～59）` 每時段 8%；`RIOTOUS（20～39）` 每時段 18%；`< 20` 暴動中不刷小偷（改走黃巾流寇事件）。`spawnChance` 放 JSON |
| **數量與壽命** | 同一城同一時段**最多 1 隻**；每日最多 3 隻；出現後存活 1 個時段，之後自行逃離；被放下失敗也會逃離 |
| **外觀** | 蒙面或縮頭的小人，頭上 `S_THIEF`（偷偷摸摸符號，新增，掛 5.x 符號組），可被抓（本玩法的 6.8.5 例外：小偷是**可被抓**對象，**不受 15 秒冷卻限制，但同一小偷只能被放 2 次**）；性別隨機（帶性別參數給台詞）|
| **為何會出現** | 玩家看得到小偷「偷錢袋」小演出（5 秒），被偷的是隨機路人（無實際損失），給玩家一個抓的理由；若玩家沒抓，小偷逃離時城池治安**本季** −0（不扣，避免處罰；只有任務與事件才扣治安）|

**(二) 治安職位判定 `peaceKeeper`**

只有我方家臣、且符合下列**任一**條件的武將，才算「負責治安」的武將（`life-pickplace-roles.json` 的 `peaceKeeper` 規則，PM 暫定）：

| # | 條件 | 說明 |
|---|---|---|
| 1 | 本城**太守**（`gov_office` 主官；官職規格書的城守職位）| 一座城只有 1 位 |
| 2 | **郡城縣令**（`magistrate`，成年子嗣內政職位，見 `非培育子嗣內政職位加成與未成年減半模型規格書`）| 成年才算，未成年子嗣不算 |
| 3 | 本季正**承接「治安巡查」類任務**（大廳 `HALL_DOM_*`、tag `security`，如 `HALL_DOM_003` 治安巡查）的武將 | 任務進行中（`Is_Accepted=true`、未完成）才算 |
| 4 | 將階 ≥ 校尉（Rank ≥ 1）**且**專長 tag 含 `guard`／`patrol`（巡邏、守衛）| 沒掛 tag 者不算；避免所有軍官都成治安官 |

> 第 1、2 項是**官職**身分，不占用 OCC；第 3 項由 QST 框架提供任務狀態，不新增占用。判定一律查「官職系統權限快照」與 QST 狀態，不在生活層另存。被占用中（出征、學府、閉關、待產、重傷）者**不算治安武將**，放下時視為普通相遇聊天。

**(三) 觸發與機率**

| 項目 | 規則 |
|---|---|
| **觸發** | 小偷被放到 `peaceKeeper` 武將身上；兩人皆未被占用；小偷本時段尚未被放第 2 次；武將**不是**被抓的一方（放的是小偷）|
| **演出** | 治安武將大喊「站住！」（走台詞），小偷掙扎；成功：武將一把拎起小偷、頭上「得意」符號、小偷被綁起「押去府衙」走場；失敗：小偷滑脫跑掉，武將跳字「跑了！」並追 2 秒 |
| **機率** | `p_catch = clamp(0.25 + 0.004 × (war + int) / 2 + 0.10 × (publicOrder < 40) + 0.05 × (場景為 gov_gate／mil_city／mkt_street) + 0.05 × (官職為太守或縣令), 0.10, 0.85)`；`war`、`int` 為武力、智力（欄位名以 GeneralConfig 為準）|
| **失敗** | 小偷逃離，**可再被放一次**（給另一位治安武將）；第 2 次也失敗或換地點則小偷消失；不扣次數、不扣友誼 |

**(四) 破案獎勵（接獎勵框架 RWD）**

成功破案發 `reward-bundle.v1` 加 `reward-pool.v1` 的組合（`BUNDLE_LIFE_THIEF_CAUGHT`＋`POOL_LIFE_THIEF_LOOT`，放 JSON；機率與數值 PM 暫定）：

| 項目 | 內容 |
|---|---|
| 固定獎 | 該城治安**本季 +1**（`publicOrder`，季結算時加；每城每季 ≤ +3）；治安武將官職經驗 +2（不超過 `NORMAL` 底數 18 的 10%，沿用官職經驗規格）；武將對主角友誼 +1（`life_pickplace_thief`，計入 6.9.0 合併上限）|
| 獎池 `POOL_LIFE_THIEF_LOOT` | 權重抽 1 項：N 銀兩 20～60（60%）；R 小件物品（贓物退還，如藥草、糧袋，30%）；SR 稀有小件或「線索」（情報 +1，9%）；SSR 稀有道具（1%）；`disclosure.public=false`（非付費抽取，不需公開機率表）；無 pity |
| 展示 | `presentation: { type: "chest", args: { skin: "wood" } }`——小木箱彈出，不跳全螢幕 |

**(五) 上限防刷**

| 項目 | 上限 |
|---|---|
| 小偷刷新 | 每城每日 ≤ 3 隻、每時段 ≤ 1 隻（見(一)）|
| 破案獎勵 | **每日 ≤ 2 次**、**每季 ≤ 6 次**（`thiefRewardSeasonCap`）；超過仍有演出與台詞，但不發獎池與治安加成 |
| 同一治安武將 | 每日 ≤ 2 次獎勵；友誼加成每季 1 次 |
| 不扣每季 6 次 | 是（結果不是武將間友誼）|

**(六) 台詞與占用／友誼**

- 台詞 `topic: "pickplace_thief"`，子類 `thief_catch`、`thief_escape`、`thief_plead`（小偷求饒）；參數加 `thiefGender`、`publicOrder`、`peaceKeeperRole`（太守／縣令／巡查／校尉）；治安武將的性格決定語氣（`Brave` 大喝、`Loyal` 公事公辦、`Gentle` 勸其自首）。
- 不寫 OCC；治安職位判定只讀官職快照與 QST 狀態；友誼只有破案 +1 一項；獎勵走 RWD 的 `reward.grant` 端點（伺服器權威、冪等、帶 `sourceType: "life.thiefCatch"`、`dedupeKey: 小偷ID`），重送不重複發獎。

#### 6.9.7 資料驅動：`life-pickplace-ext.json`（新增，實作時一併補 `life-pickplace-roles.json`）

```json
{
  "schema": "life-pickplace-ext.v1",
  "common": { "perGeneralSeasonFdCapExt": 4, "perPairDailyOnce": true },
  "rivalBrawl": {
    "calm":    { "base": 0.30, "stubbornnessWeight": 0.5, "friendLevelWeight": 0.10, "min": 0.05, "max": 0.90, "fd": 1, "stubbornBlock": 90 },
    "provoke": { "base": 0.30, "stubbornnessWeight": 0.004, "braveBonus": 0.20, "loyalPenalty": 0.20, "min": 0.05, "max": 0.90, "fd": -1 },
    "provokeSeasonCap": 2, "idleSec": 6
  },
  "drinkContest": {
    "minAge": 16, "beats": 5, "basePower": 40, "vitalityWeight": 0.3, "likesWineBonus": 15, "fatiguePenalty": 10,
    "winMood": 3, "loseMood": -2, "fd": 2, "dailyPerGeneral": 2, "seasonFdCap": 4, "tipsyNextSlot": "home_general"
  },
  "pat": {
    "maxChildAge": 4, "minAdultAge": 16,
    "base": 0.50, "charmWeight": 0.004, "kinBonus": 0.20, "ownChildBonus": 0.10, "braveHostilePenalty": 0.30,
    "closenessGain": 1, "kinMul": 2, "childSeasonCap": 6, "parentThanksFd": 1, "parentThanksSeasonCap": 1
  },
  "matchmaker": {
    "eligibility": "FEM-03", "bonusBase": 0.05, "bonusFriend": 0.10, "bonusSharedLikes": 0.03, "bonusMax": 0.15,
    "pairSeasonCap": 1, "allSeasonCap": 3, "entry": "marriage.flow.preselect"
  },
  "trainDrop": {
    "scenes": ["mil_arena", "mil_barracks", "mil_range"], "slotOverride": 1, "expBase": 2, "expMaxRatioOfNormal": 0.10,
    "instructorMul": 1.5, "injuredMul": 0.5, "fatigueMood": -2, "fd": 1, "minAgeForFd": 10, "dailyExp": 1, "seasonExpCap": 6, "seasonFdCap": 3
  },
  "tutorEnroll": {
    "minAge": 5, "maxAge": 14, "base": 0.20, "charmWeight": 0.003, "talentBonus": 0.15, "kinBonus": 0.15, "friendBonus": 0.10,
    "enrollSeasonBonus": 0.05, "lastSeatPenalty": 0.20, "min": 0.05, "max": 0.85,
    "trialItem": "ITEM_TUTOR_TRIAL", "trialDiscount": 0.20, "childSeasonTries": 2, "teacherSeasonCap": 3, "dailyPickCap": 6, "fd": 1
  },
  "thiefCatch": {
    "spawn": { "orderly": 0.0, "calm": 0.02, "unrest": 0.08, "riotous": 0.18, "perCityDailyMax": 3, "perSlotMax": 1, "lifeSlots": 1 },
    "retryMax": 1,
    "catch": { "base": 0.25, "statWeight": 0.004, "lowOrderBonus": 0.10, "hotSceneBonus": 0.05, "officeBonus": 0.05, "min": 0.10, "max": 0.85 },
    "reward": { "bundle": "BUNDLE_LIFE_THIEF_CAUGHT", "pool": "POOL_LIFE_THIEF_LOOT", "order": 1, "orderSeasonCapPerCity": 3, "officeExp": 2, "fd": 1, "dailyCap": 2, "seasonCap": 6 }
  },
  "dialogue": {
    "topics": ["pickplace_brawl", "pickplace_drink", "pickplace_pat", "pickplace_matchmaker", "pickplace_train", "pickplace_tutor", "pickplace_thief"],
    "params": ["speakerGender", "listenerGender", "relationTags", "favorability", "mood", "scene", "season", "worldEvent"],
    "fallbackLinesKeyPrefix": "life.pickplace.ext", "fallbackVariants": ["mm", "mf", "ff", "fm"], "fallbackLinesPerTopic": 6
  }
}
```

**`life-pickplace-roles.json`**（`peaceKeeper` 判定，不存人名）：

```json
{
  "schema": "life-pickplace-roles.v1",
  "peaceKeeper": {
    "anyOf": [
      { "office": "city_governor" },
      { "childPost": "magistrate", "adultOnly": true },
      { "questTag": "security", "state": "accepted" },
      { "rankMin": 1, "skillTagsAny": ["guard", "patrol"] }
    ],
    "excludeOcc": ["campaign", "expedition", "academy", "medical", "retreat"]
  }
}
```

> 行為代號補進 `friendship-action-weights.json`（各帶 `label`）：`life_pickplace_calm`、`life_pickplace_provoke`、`life_pickplace_drink`、`life_pickplace_pat_thanks`、`life_pickplace_train`、`life_pickplace_enroll`、`life_pickplace_thief`。新增符號 `S_THIEF`、`S_REDTHREAD`（掛 5 章符號組；總數 50 → 52，符號預覽頁驗收數同步）。文字一律 i18n key。

#### 6.9.8 延伸驗收

1. **宿敵大吵**：宿敵放到一起出現閃電連線與【勸架】【煽風】；勸架成功友誼 +1，煽風成功只發單挑邀約（由 6.4 接手）；6 秒不選視為放任；煽風每季 ≤ 2 次；`stubbornness` ≥ 90 勸架必失敗。
2. **拼酒**：兩人在酒館出現 5 拍拼酒；贏家心情 +3、雙方友誼 +2（同日同對只加 1 次）；輸家微醺下時段回家睡；未成年、`abstain` 者進不了拼酒。
3. **摸頭**：成年武將放到 0～4 歲幼童身旁觸發；親人親近值 ×2；家長感謝每季 1 次；幼童本身不能被抓、5～14 歲孩子才可被抓。
4. **媒人**：符合 FEM-03 條件才出現紅線與【去提親】；不符合不洩漏原因；點【去提親】進既有姻緣流程並預選該對，無任何新分支；`matchmakerBonus` 有上限 +0.15。
5. **對練**：演武場／兵營放進兩人對練 1 時段，各得小量經驗與疲勞旗標（只影響生活層心情）；每武將每季練兵經驗 ≤ 6 次、友誼 ≤ +3。
6. **私塾**：5～14 歲孩子放到已開班武將旁，依 `p_enroll` 成功後發「試聽邀請」，玩家點【報名】才扣學費（減免 20%）；沒開班、班級已滿、0～4 歲、15 歲以上都不觸發；每老師每季 ≤ 3 位。
7. **小偷**：治安 ≥ 80 不出現小偷；`UNREST` 起依機率出現，每時段 ≤ 1 隻；小偷放到太守／縣令／治安巡查中／帶 `guard` tag 的校尉身上才判定破案；被占用者不算；成功發獎池與治安 +1，每日 ≤ 2 次、每季 ≤ 6 次；失敗小偷可再放一次。
8. **共通**：六項台詞皆走台詞框架且帶性別參數，離線備援四種性別變體齊全；友誼變動全經 `FriendshipService.add`；延伸友誼合計每武將每季 ≤ +4；不寫 OCC；重新登入後結果一致。
