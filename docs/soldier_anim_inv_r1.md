# 小兵動畫缺口盤點 R1

依總 PM 2026-12-07 22:40 來信第 3 項。盤點基準為 3KLife `origin/master`（`3f8491760`），以及私有 spine-trial 的 `origin/main`（`2061b5b`）與步戰匯入來源 `origin/battle-chibi-spec`（`7b97ee6`）。動作構想與估工待戰場專家需求單校準。

## 兵種與素材

遊戲載入 `assets/resources/spine/soldiers/<包名>/<骨架檔名>`。表內步戰包名省略 `soldier_` 前綴與 `_blue / _red` 後綴。紅藍為分包與換色，Spine skin 是包內的附件／骨架設定。

| 兵種 | 骨架／包 | Spine skins | 動畫與攻擊綁定 |
|---|---|---|---|
| 槍兵 | 步戰共用 rig，`spear`（來源 22 骨） | `default`、`view_back`、`hand_mirror` | 步戰 A，優先 `attack_spear`，`duel_attack` 同突刺 |
| 弓兵 | 步戰弓配置，`bow`（來源 16 骨），共用基礎骨架含搭箭點 | `default`、`view_back` | 步戰 A，優先 `attack_bow`，`duel_attack` 同射箭 |
| 盾兵 | 藍槍兵衍生，`shield` | 步戰 B | 步戰 B，優先 `attack_shield`，`duel_attack` 同盾擊 |
| 步兵 | 同上，`infantry`，刀＋小盾 | 步戰 B | 步戰 B，共用 `attack_slash` |
| 工兵 | 同上，`engineer`，槌＋木板 | 步戰 B | 步戰 B，共用 `attack_slash` |
| 醫兵 | 同上，`medic`，藥杖＋藥箱 | 步戰 B | 步戰 B，共用 `attack_slash` |
| 水兵 | 同上，`navy`，槳＋藤盾 | 步戰 B | 步戰 B，共用 `attack_slash` |
| 陷陣營 | 同上，`elite_infantry`，步兵虎符外觀，長纓盔＋刀 | 步戰 B | 步戰 B，共用 `attack_slash` |
| 大戟士 | 同上，`elite_shield`，盾兵虎符外觀，戟＋塔盾 | 步戰 B | 步戰 B，生成器令 `duel_attack` 沿用突刺。一般普攻選片依底兵種優先找 `attack_shield`，缺片才退 `duel_attack`。現有共用下劈未綁成戟揮擊 |
| 連弩手 | `archer` 虎符，整包借用 `bow` | 同弓兵 | 同弓兵，無獨立連射。巾幗軍等未指定外觀的弓系虎符也走弓兵包 |
| 騎兵／虎豹騎／白馬義從等 | 共用騎手＋馬 v3，`soldier_cavalry_{blue,red}__mount_horse_bay`（各 57 骨） | `default`、`hand_mirror` | 紅藍包的骨、slot、skin 定義和 51 個動作相同。共用動作選擇，尚無虎符專屬演出。遊戲另有藍騎兵舊包及槍兵載入後備 |

- **步戰 A**（槍／弓來源 JSON 實查，11 個）共用 `idle`、`walk`、`dash_in`、`retreat`、`hit`、`dodge`、`fall`，另有 `duel_attack`、`attack_spear`、`attack_shield`、`attack_bow`。包內存在的攻擊時間軸須配合對應附件。步兵系 `dash_in`、`retreat` 沿用 `walk`。
- **步戰 B**（7 種衍生包，依生成器與 patch 核對）在 A 加 `attack_slash`（合計 12 個），預期 skin 為 `default`、`hand_mirror`。生成器未供 `helmet_back`，因此預期無 `view_back`。這 7 種的最終私有遊戲包未能逐檔核對。五種下劈兵的 `duel_attack` 皆從同一條 `attack_slash` 複製，共 31 個骨骼 keys，前搖頂點 0.30 秒、劈落 0.42 秒。
- **騎乘 51 個**。遊戲綁 `idle`、`gallop`（後備 `trot`）、`retreat`、`attack_spear`（後備 `thrust`）、`hit`、`dodge`、`fall`。匯出另有 `walk`、`charge`、`gallop_thrust`、`charge_mock12`、`dash_in`、`duel_attack`、`attack_shield`、`attack_bow`、`cast`、`idle_tail`；其餘 32 個為 `mount_*`、`rider_*` 與 `idle_{attack_spear,attack_shield,attack_bow,hit,dodge,fall}` 的合成分軌及接點。舊版騎兵基底可見 22 骨與 11 個步戰 A 動作，遊戲端舊後備檔未逐檔核對。

## 缺口與粗估

每筆 key 指一條時間軸上的一個手工新增或改動點，含骨、約束、附件及事件。動畫數以獨立編修的動作計，紅藍重匯出、別名、工具取樣產生的 keys 均另計。小為現有時間軸調整，中為新動作或附件整合，大含共用 rig／坐騎合成與驗收。

| 缺口 | 可重用與差異做法 | 粗估 |
|---|---|---|
| 步兵前搖 | 共用下劈＋武將 `sword_slash` 的短抬刀節拍。縮短抬刀停留，保留命中與收勢 | 小，1 動畫／8–12 keys |
| 工兵前搖 | 同一 rig／下劈。延長舉槌與頂點停留，髖與武器軌延後加速 | 小，1／10–15 |
| 醫兵前搖 | 同一 rig／下劈。縮短藥杖後拉、降低舉杖角度，保留藥箱一側的輪廓 | 小，1／8–12 |
| 水兵前搖 | 同一 rig／下劈。先收槳到身側，再由髖、軀幹帶槳抬起 | 小，1／10–15 |
| 陷陣營前搖 | 同一 rig／下劈。短預備、提早重心前移，前腳先動、刀稍後落 | 小，1／10–15 |
| 大戟士揮擊 | 保留突刺。取小兵下劈與武將長柄 `slash` 的蓄力／揮弧，新增戟揮擊，先按持盾單手做並驗盾、手、戟淨空。若要求雙手，另估共用彎肘／前握點 IK 及藏盾 skin | 中，1／30–55，雙手方案另估 |
| 連弩手連射 | 沿用步戰弓配置的持械 slot、搭箭／箭軌機制，參考武將弓預設 `actions/bow/attack_bow.yaml` 的放箭事件與回位。新建橫持連弩 skin、機件與出箭點，做一條多次釋放與回膛動畫。僅在附件需要獨立運動時加共用機件骨，雙手握持超出直臂可達範圍才增共用彎肘配置 | 中，1／45–80（以三連發估算） |
| 騎兵系變體 | 沿用 v3、`ride_profile.json`、共用 gait、現有 `charge`／`gallop_thrust`／`attack_bow`，參考趙雲騎乘 `charge`／`thrust`。先估虎豹騎重衝、白馬義從騎射各一套。由既有步態合成騎手動作，用 skin 表達甲胄／馬色／武器。現有 `horse_sheet`、`horse_war` 可作替換坐騎測項，正式戰場選型待定 | 大，2／70–130 合計（重衝 25–45、騎射 45–85，含合成整合） |

首批合計 **9 個獨立動作、191–334 個手工 keys**。範圍以現有視角、單手持盾揮戟、三連發、兩種騎兵變體估算。新美術與多視角重製需依需求單另估。

## 建議順序

1. **先統一資料入口並完成五個前搖。** 由共用工具讀取裝備／動作設定，參數化起勢時間、頂點角度、重心位移與 easing，批次產生變體。以正規化節拍和事件鎖定命中及收勢，驗證一批前後腳接觸與所有配色。兵種與虎符、clip 選擇、特效與音效時點改由同一份資料解析，沿用缺片後備。第一批保留原命中節點與總時長。
2. **接大戟士，再接連弩。** 先用戟揮擊驗證虎符可指定動作與命中事件，並保留突刺。再用連弩驗證一個動作多個出箭節點，視覺出箭與實際傷害次數依戰鬥規則分別設定。
3. **最後接騎兵。** 用現有馬匹驗證騎手動作、武器／換裝 skin 與步態可獨立組合，再擴充變體。回歸鞍座、雙手握點、馬頸／武器淨空、蹄接地、紅藍換色、鏡像及遊戲缺片後備。

共用模板可沿用 spine-trial `docs/standard/skeleton_template_v1.json` 的 H 座標做法。小兵現行 `spec/standard.json` 使用固定畫布關節，後續以模板基準頭高 H 定義骨長、握距與關節偏移（`length = ratio × H`），由產生器換算，保留舊 rig 輸出相容性。以骨／slot 語意對照武將與小兵的動作，將武器握點、騎手掛點、skin 綁定和 clip 映射放在資料中。所有修正回到共用工具或模板，輸出由流程重建。

**查核入口**　3KLife 的 `assets/scripts/battle/shared/{UnitPresentationConfig,AttackStyle,AttackShotStyle}.ts`、`assets/scripts/core/config/TallyCardCatalog.ts`、`tools_node/battle-chibi/`。spine-trial 的 `tools/soldier_rig.py`、`tools/mount/`、`spec/mount_contract.json`、`actions/`、`characters/*/out/` 和 `export/game/spine/soldiers/`。
