# 動態組出來的翻譯鍵（底 2d7be4c1fb，只寫不改；讀碼＋比對，未實機）

量法：掃出 368 種 `` `前綴.${x}` `` 樣板，比對四語翻譯檔。四語鍵集合完全相同（各 20595），所以**沒有「只缺某一語」的情形**；缺就是四語一起缺。
**涵蓋限制**：只查了「整個樣板一個鍵都對不到」的，以及有中文墊底表可列舉的家族。已對到部分鍵的樣板（約 330 種）沒有逐一把 `x` 的所有值展開，不能保證那裡沒缺。

## 玩家看得到（缺鍵、顯示中文墊底；英日版看到中文）
| 鍵 | 數量 | 哪裡看到 |
|---|---|---|
| `ui.origin.region.<州>.intro`／`.famous` | 26 | 開新局選出身地 |
| `ui.origin.<出身>.picker`／`.line` | 24 | 開新局選出身 |
| `life.ring.<動作>` | 16 | 街上對人的動作環 |
| `ui.spirit_card.*` | 7 | 英靈卡詳情 |
| `life.mishap.*` | 7（含 `.hist.*` 5） | 街上意外事件 |
| `life.duo.10/19/23.a/b` | 6 | 街上兩人對話 |
| `ui.fate.omen.0-2` | 3 | 天命相關提示 |
| `life.work.errand.*` | 3 | 跑腿打工 |
| `ui.academy.flow.enroll.need_token_next_season`、`ui.rival.ux.ally_hint`、`ui.season_story.cl63.body` | 3 | 學府入學、對手榜、季節故事 |

## 看不到
- `year1.first.*_v2`／`_short` 16 鍵：第一年改版開關 `firstYearRework`=false。
- `ui.reward.badge.<id>`（榮譽牆）：用 `t()` 沒墊底，一旦有徽章會直接露鍵名；目前資料裡 `badgeUnlocked` 一律 null，走不到。
- `worldStage.lord.line.<語氣>.<n>`：沒有任何鍵；只有台詞檔取不到時才會用，走到就露鍵名。
- 重試提示／重播那幾種 `...-retry.${n}`：是去重用的代號，不是翻譯鍵。

## 查過沒缺
`battle.explain.*`（69）、`battle.deployHint.mech.*`、`world.event.ally_aid_*`（走自己的四語表）、`domestic.line.*`／學府榮銜（有鍵且有墊底）。

## 建議
上表 95 鍵交翻譯組；出身畫面最早、量最大，先補。`ui.reward.badge` 與 `worldStage.lord.line` 建議改用 `tr()` 加中文墊底，免得哪天走到。
