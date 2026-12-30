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