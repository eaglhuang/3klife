# 外交盟軍援兵請援與諸侯派兵決策規格書（分片索引） — 資料與決策、戰後友好度（§5-§6）

> 這是 `外交盟軍援兵請援與諸侯派兵決策規格書.md` 的「資料與決策、戰後友好度（§5-§6）」分片。完整索引見 `docs/遊戲規格文件/系統規格書/外交盟軍援兵請援與諸侯派兵決策規格書.md`。

## 5. 資料與決策

### 5.1 答應機率公式（暫定）

先檢查硬性拒絕（§5.2）；通過才算機率：

```
P = clamp( base
         + relationTerm
         + honorTerm
         + aggressionTerm
         + cautionTerm
         + enemyHateTerm
         - troopsTerm
         - recentLossTerm
         - pesterTerm
         , pMin, pMax )
```

| 項 | 公式 | 暫定值與說明 |
|---|---|---|
| base | 常數 | 0.35 |
| relationTerm | (relation − 40) / 100 × 0.5 | relation 40 為零；100 時 +0.30；40 以下為負 |
| honorTerm | (honor − 50) / 100 × 0.3 | 重信的人講義氣，±0.15 |
| aggressionTerm | (aggression − 50) / 100 × 0.15 | 好戰的人愛熱鬧，±0.075 |
| cautionTerm | −(caution − 50) / 100 × 0.3 | 謹慎的人少出門，±0.15 |
| enemyHateTerm | clamp(−relationToEnemy / 100, 0, 1) × 0.25 | 盟友本來就討厭這個敵人，最多 +0.25；沒有國際關係資料時取 0 |
| busyTerm | — | **12/11 二次裁決：已移除，不再扣減**。忙碌（§5.7）改由下方係數統一處理 |
| troopsTerm | 0.30 × max(0, (3000 − troops) / 3000) | 兵少就不敢分兵，最多 −0.30 |
| recentLossTerm | 0.15 | 盟友近 `recentLossSeasons` 季內吃過敗仗 |
| pesterTerm | 0.10 × max(0, 本季已被你邀請次數 − 2) | 同一季被問太多次會嫌煩 |
| pMin / pMax | 0.05 / 0.95 | 不讓結果變成必定或必不 |

七軸讀 `lord-personality.json` 的 `nations.<id>.personality`（0～100）。貪財 greed 只影響送禮加成倍率（§5.9）與台詞風格。

**算例（暫定值）**

- 劉備：relation 70、honor 95、aggression 35、caution 55、兵 5000、不忙。P = 0.35 + 0.15 + 0.135 − 0.0225 − 0.015 = **約 0.60**。
- 曹操：relation 45、honor 35、aggression 70、caution 40、正在打仗。P = 0.35 + 0.025 − 0.045 + 0.03 + 0.03 − 0.35 = 0.04，夾到 **0.05**。

### 5.2 硬性拒絕與「兩難事件」

硬性拒絕（不擲骰，直接給理由）：

| 條件 | 理由代碼 |
|---|---|
| `relation < 0`（盟約名存實亡） | `low_trust` |
| 盟友名冊沒有可派武將（全冷卻、被占用、重傷） | `no_general` |
| 盟友總兵力低於 `minTroopsToSend`（暫定 800） | `troops_thin` |

**兩難事件（使用者裁決，取代原「與敵有盟約就強制拒絕」）**：盟友與本場敵方也有盟約（或姻親）時，不直接拒絕，改播一段對話事件，由盟友個性決定幫誰：

```
tilt = 0.5*(relationToPlayer - relationToEnemy)/100
     + 0.3*(honor - 50)/100  * (我方是先被宣戰者 ? +1 : -1)   // 重信者站「被欺負的一方」
     + 0.2*(greed - 50)/100  * (敵方送過禮 ? -1 : 0)
     + 0.15*(cunning - 50)/100 * (我方較強 ? +1 : -1)          // 詭詐者押強者
pHelpPlayer = clamp(0.5 + tilt, 0.1, 0.9)    // 暫定
```

- 擲骰（同 §5.6 種子）：幫玩家 → 照常走 §5.1 機率（再 +0.10 義氣加成）；幫敵方 → 拒絕並可能「回信勸和」（盟友選了敵方，玩家邦交依下方 −5 扣）；兩邊都不幫 → `neutral_stance` 拒絕。
- 對話兩段：先「盟友為難」獨白（依個性），再「決定」台詞（§8 `dilemma.*`）。
- 盟友選了敵方：與玩家邦交 −5（暫定，重信者 −8，因為「背盟」更傷）。

### 5.3 盟友派誰（挑人規則）

候選：盟友 `officerRoster` 中，扣掉冷卻中、被占用、俘虜、重傷者。

1. 算「慷慨度」 `g = clamp((relation − 40) / 60, 0, 1)`。
2. 算出兵百分位 `s = clamp(0.35 + 0.5×g + 0.15×(honor−50)/50 − 0.2×(caution−50)/50, 0.2, 1.0)`。
3. 候選依總戰力由弱到強排名，轉成百分位（最弱 0、最強 1），選百分位最接近 `s` 的人；同分取名冊順序在前者。
4. 效果：交情深、重信的盟友會派最強的人；交情普通或謹慎的盟友派中等或偏弱的人。

**君主親征（使用者裁決，暫定）**：同時滿足才有機率，滿足時君主本人取代挑人結果：

| 條件 | 暫定值 |
|---|---|
| relation | ≥ 90 |
| 結盟已滿 | ≥ 8 季 |
| 君主個性 | honor ≥ 80，且 caution ≤ 60 |
| 君主狀態 | 不忙於戰事、兵力 ≥ 3000、君主不在冷卻 |
| 機率 | `pRoyal = clamp(0.10 + (relation−90)/100×1.0 + (honor−80)/100×0.3, 0, 0.35)`；親征要先過 §5.1 答應才擲 |

- 君主冷卻比一般武將長：派過後 **8 季**。
- 君主遵守「主角不死」同一原則：君主受傷只寫「撤退」，不寫死亡、不影響其政權存續。
- 親征時君主的專屬台詞類別 `royal.*`（§8），並顯示特別提示「某某親自來了」。

### 5.4 援軍帶什麼兵

1. 該武將若持有虎符，帶該虎符的兵種與專屬戰法，以「出借的虎符卡」顯示在玩家左側的盟軍預告卡（只看、不可拖，§7.2）。
2. 沒有虎符，取他 `troopAptitude` 最高的兵種，產生無虎符的一般兵種卡。
3. **出借不轉移所有權**：不動虎符唯一持有性（doc_spec_0424），不觸發忠誠度浮動，戰後卡片自動消失。
4. 兵力與糧草由盟友承擔，玩家不付糧草。
5. **盟軍卡不佔玩家部署點數，也不佔精銳部隊上限與出戰卡組槽**（使用者裁決）。

### 5.5 冷卻與一次一位

- 同一武將派過後，須經過至少 4 個季（一年四季），以 `totalSeasonsElapsed` 計：可再派條件為 `現在季序 ≥ lastAidSeason + 4`。
- 冷卻從**戰鬥正式開始**那一刻起算；邀請後玩家取消戰鬥、援軍沒進場，不吃冷卻。
- 冷卻以武將為單位。盟友有別的武將可輪流派，但**一場只會來一位**（任何盟友、任何時刻，場上盟軍援軍至多 1）。
- 盟友名冊全部在冷卻時，該盟友顯示「冷卻中，還要 N 季」，N 取名冊中最早解除者。

### 5.6 亂數

`rollAidResponse` 用獨立種子：`hash(battleId, nationId)`，與 §4.3 同一種子（12/10 PM 裁決，已刪 inviteSeq），不消耗局內亂數流（作法同 `recruitRandom`），不影響既有擲骰結果。

### 5.7 「盟友自己正在打仗」判定

優先序：

1. 有他國對該盟友的進行中宣戰事件（`war_declare_*` 且未結案），或該盟友對他國的出兵紀錄在本季。
2. 該盟友 `atWar = true`（對玩家宣戰的旗標，本來盟友不會有，仍判）。
3. 資料不足時視為不忙。

**忙碌時的處理（12/11 使用者裁決，取代「忙碌直接回絕」）**：忙碌不再直接擋派援，改為降低答應機率。
- 忙碌時**不再**扣 §5.1 的 `busyTerm`／`busyPenalty`（避免雙重扣減）；§5.1 基礎機率以無忙碌扣減計算，最終機率只乘 `busyAcceptCoefficient`（暫定 **0.4**，存於 `ally-aid-flow-tuning.json`）。
- 最終擲骰沿用同一個種子 `hash(battleId, nationId)`，係數 ≤ 1 時只會更難答應，不會因此變容易。
- 係數設 0 即等同舊的「直接不能派」；設 1 即不降低。
- 盟友武將名冊全在冷卻／休養仍照擋（§5.5），不受忙碌規則影響。

### 5.8 存檔欄位（新增，缺漏時補預設）

```
allyAid: {
  version: 1,
  generalCooldowns: { [generalId]: { nationId, lastAidSeason, count } },
  nationAskCount:   { [nationId]: { season, asks, refusals } },
  incomingAsks:     { [nationId]: { lastAskSeason, pending?, declines } },   // §5.10
  history: [ { battleId, nationId, generalId, season,
               outcome: 'win' | 'lose' | 'retreated' | 'cancelled' } ]   // 只留最近 12 筆
}
```

- 掛在天下／外交層存檔區，不改 `NationState` 既有欄位語意。舊存檔缺 `allyAid` 時補空物件，型別錯誤補預設並警告（比照 #3660 讀檔防呆）。
- 場內暫態（不存檔，只存在戰鬥 session）：

```
BattleAllyAidSession {
  invites: [ { nationId, state: 'sent'|'accepted'|'refused'|'superseded',
               reasonKey?, generalId?, answerAtSec } ],
  accepted?: { nationId, generalId, tallyId?, troopType, arriveAtSec },
  deployed: boolean, retreated: boolean
}
```

### 5.9 送禮換答應率（使用者裁決，暫定）

- 請援時可**附一件禮物**（每次邀請最多一件，每位盟友獨立）。禮物走送禮系統（#3679）：呼叫 `giveGift(api, generalUid, itemId, react)` 取得 `tone`（`like`／`neutral`／`dislike`）與 `pickGiftTag` 的偏好標籤；對象為該盟友的君主（君主 uid）。禮金則走既有 `RivalNations` 送禮（`GIFT_RELATION_GAIN`）。
- 答應率加成：

| 禮物反應 | giftTerm |
|---|---|
| 合胃口（like） | +0.10 |
| 普通（neutral） | +0.05 |
| 不合（dislike） | 0，且 −0.02（送錯了有點尷尬） |

- **上限**：`giftTermMax = 0.15`；與 relationTerm 合計後仍受 pMax 0.95 限制。貪財 greed ≥ 70 的君主 giftTerm ×1.3（但仍不超過 0.15）；重信 honor ≥ 80 的君主 ×0.7（「不收禮也會幫」）。
- 拒絕時禮物**退還**；答應則收下（消耗）。同一件禮物不重複送同一盟友同一場。
- 送禮本身的邦交增量（`giftRelationGain`）照既有規則，不另計；不能用「連續請援＋送禮」洗邦交（同季邀請超過 `pesterFreeAsks` 後 giftTerm 歸零）。
- 介面：邀請前格子上有「附禮」按鈕，開背包成品選一件，顯示預期效果提示（只提示「看起來會喜歡」等白話，不顯示機率數字）。

### 5.10 盟友也會請玩家出兵（使用者裁決：外交雙向）

**流程**
1. 每季結算時，每位盟友（未滅亡、邦交 ≥ 40）擲 `pAskHelp`：該盟友本季「有戰事」（被宣戰或主動出征，見 §5.7）才擲，機率 `clamp(0.25 + (aggression−50)/100×0.2 − (caution−50)/100×0.15, 0.05, 0.6)`，每國每 `askHelpCooldownSeasons`（暫定 4）季至多一次。
2. 產生世界事件 `ally_asks_help`（involvesPlayer）：「{君主}來信：{敵方}打過來了，請派人支援。」玩家三選：
   - **出兵**：答應後再選一種方式（使用者裁決）：
     - **親自進戰場**：玩家帶自己的卡組打一場以盟友敵人為對手的戰場，勝敗按真實戰果結算（勝 +10；敗 −2，盡力了；中途撤退 −5）。
     - **派一位武將在天下層自動結算**：走人員占用，占用 1 季，不用打戰場；以名冊戰力＋隨機結算援助結果（勝／平／敗，暫定機率由武將戰力比決定）。勝：邦交 +8；平：+3；敗：−2（但仍比不去好）。不扣糧草，兵力小損（暫定 −100 兵，同宣戰事件量級）。
   - **送物資代替**：花一份禮物或糧草（暫定 500 糧）：邦交 +3，不占武將。
   - **婉拒**：不幫的扣好感（下表）。
3. 玩家 **3 季內不回應**視同婉拒。

**不幫的扣好感（暫定）**

| 盟友個性 | 婉拒邦交 | 說明 |
|---|---|---|
| honor ≥ 70（重信） | −10 | 「說好同盟，怎麼見死不救」 |
| 一般 | −6 | |
| honor ≤ 30 或 caution ≥ 70 | −3 | 無所謂／自己也常不幫人 |
| 同一盟友連續婉拒第 2 次 | 再 −4 | 累積失望 |
| 同一盟友曾替玩家出過兵（`allyAid.history` 近 8 季內） | 扣好感 ×1.5 | 欠人情不還 |

- 好感扣到 `relation < ALLIANCE_MIN_RELATION`（40）時，盟友在 §5.1 的 relationTerm 變負，等於變得更難請；跌破 0 則盟約名存實亡（§5.2 `low_trust`）。
- 玩家「出兵」成功後，盟友在下次被請援時 `giftTerm` 之外另加 `favorTerm = +0.05`（人情，最多疊 2 次，暫定）。
- 存檔：`allyAid.incomingAsks: { [nationId]: { lastAskSeason, pending?: {season, enemyId}, declines } }`。

### 5.11 盟軍自己挑路（使用者裁決，暫定）

不改五路對撞與小兵只打同路正面兩條核心規則；挑路只決定「這位武將從哪一路上場」，上場後照一般武將規則。

對 5 路各算分，取最高者（同分取中路、再同分取離敵將近者）：

```
laneScore = wPressure * pressure * (0.5 + aggression/100)
          + wGap      * gap      * (0.5 + honor/100)
          - wDanger   * danger   * (caution/100)
```

- `pressure`：該路敵方兵力占全場敵方的比例（0～1），好戰者愛往壓力大的路。
- `gap`：該路我方兵力相對短缺的程度（0～1），重信者愛補缺口、救急。
- `danger`：該路出現敵方主將或相剋兵種的程度（0～1），謹慎者躲開。
- 暫定權重 `wPressure=1.0`、`wGap=0.8`、`wDanger=0.6`；放 `ally-aid-tuning.json`。
- 戰場事實（兵力分布、敵將所在、相剋）由戰場專家提供查詢介面；缺資料時退回中路。
- 上場時機：開戰後 `arriveAfterSec` 到達，顯示「某某從第 N 路來援」。
- **12/12 實作現況（使用者 12/12 本人確認：依本節權重挑路）**：`ally-aid-battle-tuning.json` 的 `lanePick` 開關預設 `laneScore`（本節公式，權重 1.0／0.8／0.6 放同檔 `laneWeights`）；`fewestPlayer`（挑我方部隊最少的路）留作備案。`danger` 暫以「該路有敵方主將」計（相剋資料戰場尚無介面），`aggression`／`honor`／`caution` 缺值取 50。

### 5.12 結盟流程、永久、上限 3（使用者裁決）

> 本節取代「結盟有年限、可續約」的上一版裁決：**結盟永久，直到有一方毀約；沒有年限，也不用續約。**

**結盟**
1. 邦交達門檻（`ALLIANCE_MIN_RELATION` = 40）才出現外交指令「提出結盟」。
2. 玩家用外交指令提出，**對方依個性決定**：

```
pAccept = clamp( 0.30
               + (relation - 40)/100 * 0.6
               + (honor - 50)/100 * 0.15
               + commonEnemyTerm            // 與玩家有共同敵人 +0.15，無則 0
               + (ambition - 50)/100 * 0.10 * (玩家國力高於對方 ? +1 : -1)
               - (caution - 50)/100 * 0.10
               - 0.20 * (對方已有 3 個盟約 ? 1 : 0)   // 見下
               , 0.05, 0.90 )
```

3. 被拒：該國 `proposalBlockedUntil` 設為 2 季後（沿用既有欄位），邦交不扣。
4. 結盟成功：`allied = true`，`ALLIANCE_RELATION_GAIN` +30（既有），不設到期欄位。

**上限 3 個盟友**
- 玩家同時最多 3 個盟友。已滿 3 個時，「提出結盟」按鈕灰掉，提示「盟友已滿，先解除一個才能再結」；玩家須先毀約其中一個。
- 對方（AI 勢力）自己的盟約數另行管理，沿用既有 AI 外交規格；暫定同樣上限 3，已滿時對玩家的結盟機率 −0.20（見上式）。

**毀約與攻打盟友（玩家主動）**

| 影響 | 數值（暫定） |
|---|---|
| 被毀約／被攻打的盟友 | 毀約：既有 `BETRAY_ALLIANCE` −80；攻打：既有 `ATTACK` −50 並自動解盟；兩者 `allied=false` |
| 玩家名聲（`renown`） | 大扣：毀約 −30、攻打盟友 −40（名聲分數沿用名聲系統單位；系統不存在時先記 `renownPending`） |
| 全天下其他勢力邦交 | 小扣：每國 `Δ = −clamp(round(3 + (honor−50)/100×4), 1, 8)`，**重信的諸侯扣更多**（honor 95 約 −5，honor 30 約 −2） |
| 與被背叛者友好的勢力 | 上式 ×1.5；與被背叛者本就敵對（relation ≤ −40）者上式降為 −1（「活該」） |
| 重新結盟 | 與同一國 8 季內不可再結 |

- 若邦交資料不足（不知道勢力間關係），只套用基本 Δ。
- AI 對玩家的毀約由既有 `RivalPlayerEvents` 的背盟事件處理，不另開。

### 5.13 數值 JSON 建議清單（暫定）

建議檔：`assets/resources/data/world-stage/ally-aid-tuning.json`

`baseChance`、`relationWeight`、`honorWeight`、`aggressionWeight`、`cautionWeight`、`enemyHateWeight`、`busyPenalty`、`troopsPenaltyMax`、`troopsPenaltyFloor`（3000）、`minTroopsToSend`、`recentLossPenalty`、`recentLossSeasons`、`pesterFreeAsks`、`pesterPenaltyPerAsk`、`pMin`、`pMax`、`cooldownSeasons`（4）、`royalCooldownSeasons`（8）、`royal.*`（§5.3 條件與機率）、`dilemma.*`（§5.2 權重與扣好感）、`gift.*`（§5.9 加成、上限、倍率）、`askHelp.*`（§5.10 機率、冷卻、各邦交增減）、`replyDelayBaseSec` / `replyDelayCautionSec`、`historyLimit`，以及 §6 的全部友好度增減。

補充：`laneWeights.*`、`alliance.baseAccept`、`alliance.maxAllies`（3）、`alliance.refuseBlockSeasons`（2）、`alliance.rejoinBlockSeasons`（8）、`alliance.breakRenown`、`alliance.attackRenown`、`alliance.worldRelationBase`／`honorScale`／`min`／`max`、`aidLoss.*`（§6）。

## 6. 戰後友好度與連帶處理（暫定）

| 情況 | 邦交 relation | 說明 |
|---|---|---|
| 我方勝，援軍有出場 | +5 | 一起打贏，交情加一點 |
| 援軍立功（擊退數達門檻或參與擊破敵將） | 再 +3 | 立功門檻由戰場專家提供事實 |
| 共同擊破該盟友的宿敵 | 沿用既有 `DEFEAT_NEMESIS_TOGETHER` +20 | 不重複計 +5 |
| 請援的這場打輸了 | 依個性算，見下方公式 | 重信的不在意，好面子的會生氣 |
| 援軍本場被打到撤退 | −2，該將另加 1 季休整（冷卻延長至 5 季） | 只寫「撤退」「負傷」，不寫死亡；主角不死原則不變 |
| 玩家在援軍到場後立刻整隊撤退 | −5 | 「丟下盟友自己跑」 |
| 被拒絕 | 0 | 拒絕不是壞事，不扣邦交 |
| 同季被問超過 2 次後仍被問 | 每次 −1（見 pesterTerm） | 煩了 |
| 盟友被拖累：援軍參戰使該盟友與本場敵方結怨 | 敵方對該盟友 relation −10；之後該敵方宣戰時優先考慮該盟友（機率 0.15，暫定） | 「盟友被拖下水」是天下大勢的連鎖，讓外交有代價 |

**打輸時盟友的反應（使用者裁決，暫定）**

```
faceTerm   = max(0, (charm - 50)/50)        // 好面子／好排場
vanityTerm = max(0, (ambition - 50)/50)     // 好強
loyalTerm  = max(0, (honor - 50)/50)        // 重信
m          = 輸得多慘（0～1）：敵方擊破比例與我方主將生命損失的平均
retreatAdd = 援軍本場撤退 ? 2 : 0
Δ = - clamp( round( (2 + 6*faceTerm + 2*vanityTerm - 4*loyalTerm) * (0.6 + 0.4*m) + retreatAdd ), 0, 12 )
```

- 算例：劉備（honor 95、charm 75，m=0.5）約 0；好面子者（charm 80、honor 40，m=0.5）約 −6，再撤退則 −8。
- `Δ ≤ −5` 時盟友「記仇」：4 季內對玩家的 §5.1 答應率再 −0.10（`grudgeTerm`），並播 `result.lose.angry`；`Δ = 0` 播 `result.lose.calm`（「輸贏一起扛」）。
- 輸了但援軍立功時，Δ 減半（四捨五入）。

- 邦交一律走 `applyRelationEvent` 與 `clampRelation`，不另寫夾取。
- 「被拖累」連鎖交給總 PM 的天下大勢事件層（`world-event-catalog.json` 新增 `ally_dragged` 事件），玩家可選擇「道歉並送禮」（沿用送禮公式）或「自己扛」。
