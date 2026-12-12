# 委託：生活圈缺景點場景圖（P-spots，12/13）

寄件：life-missing-spots（3KLife 生活圈）
收件：Codex
優先級：中高（技能入口要有場景才能接線）

## 一、用途

生活技能「點進景點練習」需要對應的場景大圖。目前下列技能所在景點沒有場景圖，或景點不在市井大街，需要補圖。以下清單已合併成最少張數，共 **10 張新圖**；其餘 4 項沿用現有圖，不需新畫。

資料來源：`assets/resources/data/life-skill-entry-map.json`（PR #4468 分支 `claude/life-skill-entry-batch5`）與 `docs/life-city-plan.md`（洛陽六分區＋城外野地）。

## 二、清單

### 1. 主線 10 項（pendingReason 為主，共 10 項，含 1 張共用）

| 技能 | 景點（spotId） | 建議區 | 處理 | 建議檔名 |
|---|---|---|---|---|
| chess_art 棋藝 | edu_chess 棋院 | 文教（mansion） | 沿用現有圖 | 不需新圖 |
| music_tea 茶樂 | edu_music 樂坊 | 文教（mansion） | 沿用現有圖 | 不需新圖 |
| horse_care 養馬 | gov_stable 官馬廄 | 官府（gov） | 沿用現有圖 | 不需新圖 |
| ferrying 擺渡 | out_ferry 渡口 | 城外水邊 | 沿用現有圖 | 不需新圖 |
| carpentry 木工 + jade_carving 玉雕 | craft_workshop 工坊（兩技能共用一棟） | 商業（market） | **新圖 1 張** | `craft_workshop.png` |
| hunting 狩獵 | out_hunt 獵場 | 城外林地 | **新圖 1 張** | `out_hunt.png` |
| divination 占卜 | gov_stargazing 觀星台 | 官府（gov） | **新圖 1 張** | `gov_stargazing.png` |
| spear_drill 長槍操練 | mil_ground 校場 | 軍營（mil） | **新圖 1 張** | `mil_ground.png` |
| snacks 小吃 | mkt_snack 小吃攤 | 商業／市井 | **新圖 1 張** | `mkt_snack.png` |

主線新圖小計：**5 張**（craft_workshop、out_hunt、gov_stargazing、mil_ground、mkt_snack）。

### 2. 籌備中次要 7 項（spotStatus 為 preparing）

| 技能 | 景點（spotId） | 建議區 | 處理 | 建議檔名 |
|---|---|---|---|---|
| dyeing 染布 + pottery 製陶 + rope 編繩 | home_general 民居（三項共用一張） | 民居（home） | **新圖 1 張** | `home_general.png` |
| pickling 醃漬 | home_garden 後院菜園 | 民居（home） | **新圖 1 張** | `home_garden.png` |
| midwife 接生 | home_nursery 育嬰堂 | 民居（home） | **新圖 1 張** | `home_nursery.png` |
| beekeeping 養蜂 | out_orchard 果園蜂場 | 城外林地 | **新圖 1 張** | `out_orchard.png` |
| stargazing 觀星 | mtn_deep 深山 | 城外深山 | **新圖 1 張**（與 herbal 採藥共用，herbal 同在 mtn_deep） | `mtn_deep.png` |

次要新圖小計：**5 張**。

### 3. 合計

- 新圖共 **10 張**（主線 5＋次要 5）。
- 沿用現有圖 4 張（edu_chess、edu_music、gov_stable、out_ferry）。
- 合併效果：民居 4 項技能（dyeing、pottery、rope、weaving）共用 `home_general`；工坊 2 項（carpentry、jade_carving）共用 `craft_workshop`；深山 2 項（herbal、stargazing）共用 `mtn_deep`。

### 4. 說明

- 工作表 pendingReason 實際數到 **10 項**（不是 11 項）：chess_art、music_tea、carpentry、horse_care、hunting、divination、spear_drill、snacks、ferrying、jade_carving。已全部列入。
- 「籌備中」7 項已全部列入次要清單。

## 三、每張場景的外觀與可辨識要求

- **遠看可辨**：每張圖在戰局之外的 1280×720 畫面上，一眼就能看出是什麼地方（例如獵場要有弓、網、獸皮架；校場要有長槍架與木樁；觀星台要有渾天儀或星盤）。
- **一張一個主題**：一張圖只畫一個景點；工坊、民居這類共用圖，要做出「多個工作區」的感覺（例如工坊：一邊木工桌、一邊玉雕台）。
- **與洛陽風格一致**：古代中國北方（司隸）風格，色調接近現有 `mkt_smithy.png`、`edu_chess.png`、`gov_stable.png`、`out_ferry.png`，請開這四張對照。
- **不畫人臉**：場景內不畫可辨識人臉；如需人物，只畫背影或遠景小人。
- **不放文字招牌以外的中文字**：招牌字請留空白或用簡單字形，後續由程式用 i18n 疊字。

## 四、尺寸與檔名

- 尺寸：**1280×720**（與現有 `assets/resources/life/scenes/` 同尺寸，已核對）。
- 格式：PNG，不透明背景。
- 檔名：照上表「建議檔名」，全部小寫、底線分隔、不加版本後綴。檔名必須等於景點 spotId，例如 `mil_ground.png` 對應 spotId `mil_ground`。
- 存放路徑：`assets/resources/life/scenes/`。

## 五、風格參考

- 現有場景：`assets/resources/life/scenes/mkt_smithy.png`、`edu_chess.png`、`gov_stable.png`、`out_ferry.png`。
- 城市規劃：`docs/life-city-plan.md`（§1 功能對照、§5 缺圖優先序）。

## 六、驗收項

1. 10 張圖全部存在，檔名與 spotId 完全一致。
2. 尺寸全部 1280×720，PNG 格式。
3. 每張圖縮到手機大小（約 1/4）後，仍能看出主題。
4. 沒有人臉特寫，沒有亂碼或錯字招牌。
5. 與四張參考圖的色調、畫風一致。
6. 每張都有對應的 `.meta`（Cocos 自動產生，請一併提交）。

## 七、交付方式

- 開 **draft PR**，分支名稱：`codex/life-missing-spots-1213`。
- PR 內容**只能包含**：10 張 PNG 與對應 `.meta`。不要改任何程式、資料表或文件。
- 請逐檔加入 git（不要 `git add -A` 或 `git add .`）。
- PR 標題建議：`art(life): 缺景點場景圖 10 張（P-spots）`。
- 做完後回信到 `mailbox/from-codex/`，寫明 PR 編號與完成張數。

## 八、其他

- 若某張圖與參考風格落差大，先回報，不要自行改用其他景點名稱。
- 有任何疑問先寫信，不要等待。
