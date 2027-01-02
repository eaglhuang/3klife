# 系統卡：戰場（v1）

- **一句話說明這個系統**：承載戰場對決、34 支虎符精銳兵種、武將戰法／奧義大招過場、場景戰法節拍與歷史戰役（赤壁樣本）。
- **主規格**：`docs/planning/tiger-tally-34-troops-visual-spec.v2.md`（對齊 `elite-troop-codex-v1.json` 真實兵種名）
- **程式在哪**：未查（待總 PM／程式補戰場主場景與結算檔案）
- **製作人決定**（皆附決策帳本編號）：
  - [D-380] 戰場 Q 版以「火場六將」為標準（斜上視角），**武將站直 `2.6` 頭（允許 `2.5～2.7`）**，頭皮頂到下巴為一頭（不含髮冠／髮髻／馬尾／鬍鬚；戴盔從盔頂算不含頂飾）；出招蹲低約 `2.2～2.3`；壯漢（張飛、典韋、許褚）可到 `2.4`；軀幹約 `0.65` 頭、腿約 `0.95` 頭；長槍全長約身高 `2` 倍；小兵照定案樣本不變；先前其他數字作廢（`1334` 定案）；驗收須並排實機截圖。
  - [D-381] 強敵對決定稿「宿敵降臨」一左一右紅綠兩半＋閃電大 VS（男女版皆定稿）。
  - [D-382] 強敵對決魂獸：女上方一株花、男上方動物虛影（第一批 16 位已核准）。
  - [D-403] 戰場介面固定玄鐵冷灰黑，地面亮度隨場景調整，放戰法降三成、大招降六到七成。
  - [D-411] 遠距離狙擊類戰法可打軍師爆頭使其失去智力加成，小兵擔架抬走搞笑不見血。
  - [D-414] 我方交情夠會合擊、敵將交情夠會放水，看真實交情並影響結算。
  - [D-415][D-416] 衝鋒限拒絕單挑（武力差 ≤ 10）或落後剩一兵；衝出被九角圍毆，文官可羞辱或挖洞。
  - [D-417][D-418][D-419][D-420][D-421] 單挑致敬三國志 2；男扣武力女扣魅力（未滿 18 冒星星）；女女看魅力；呂布對貂蟬必暈倒；夫妻／情侶檔男方必輸。
- **補充文件**（什麼時候要看）：
  - `docs/planning/beast-legion-8-candidates-spec.v2.md`：看 8 支猛獸軍團候選（已換下重複戰象／雪狼）時。
  - `docs/planning/scene-tactics-6-beat-sheets-spec.v2.md`：看 6 種場景戰法節拍表（火攻焦痕／水淹亮邊）時。
  - `docs/planning/top30-generals-ult-cutscene-spec.v1.md`：看 30 位名將大招過場時。
  - `docs/planning/ult-shouts-and-22-classification-spec.v1.md`：看大招喊聲與 22 招分類表時。
  - `docs/planning/battle-chatter-and-duel-lines-6samples.v2.md`：看戰場台詞與單挑台詞（讀 `FriendshipService`）時。
  - `docs/planning/v67-battle-precast-shouts.v1.md`：看已採用之 v67 戰場喊話 12 句時。
  - `docs/planning/historical-battles-and-leisure-v2.md`：看歷史戰役赤壁樣本 v2 時。
- **關聯系統**：
  - **武將養成**：五段覺醒與 30 位名將招牌大招表現直接連動。
  - **道具經濟**：產出虎符精華、戰法筆記、武器材料、極限挑戰令、劣質高粱。
  - **人際關係**：單挑與戰場對話讀既有 `FriendshipService` 配對交情（D-409、D-422）。
- **已被取代（已過時）**：
  - `tiger-tally-34-troops-visual-spec.v1.md` → `tiger-tally-34-troops-visual-spec.v2.md`
  - `beast-legion-8-candidates-spec.v1.md` → `beast-legion-8-candidates-spec.v2.md`
  - `scene-tactics-6-beat-sheets-spec.v1.md` → `scene-tactics-6-beat-sheets-spec.v2.md`
  - `battle-chatter-and-duel-lines-6samples.v1.md` → `battle-chatter-and-duel-lines-6samples.v2.md`
  - 舊「戰場垃圾話草案」→ `battle-chatter-and-duel-lines-6samples.v2.md`
- **還沒決定**：
  - 8 支猛獸軍團是否全數實裝。
  - 近／中距離圍毆強度與情誼合擊／放水機率門檻（D-414、D-416）。
  - 34 支虎符兵種以 `elite-troop-codex-v1.json` 為唯一名稱來源，其餘戰法數值待模擬確認。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 衝鋒被拒單挑要武力差多少內？→ 總入口 → 戰場卡「製作人決定」→ 10 以內（D-415）。
  2. 赤壁假如分支有哪兩條？→ 總入口 → 戰場卡 → `historical-battles-and-leisure-v2.md`（水淹／夜襲）。
  3. 火攻場景戰法節拍在哪？→ 總入口 → 戰場卡 → `scene-tactics-6-beat-sheets-spec.v2.md`。
