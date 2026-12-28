# 學府養成整輪模擬（sim-academy-run）

在 Node 直接跑潁川書院 36 回合，給平衡用。呼叫正式規則（`applyAcademyStep`、訓練引擎、夏訓、風華祭、結業結算、期末加點），單執行緒，同參數同種子輸出完全相同。

## 指令（專案根目錄，需先 `npm ci`）

```bash
npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
  --project tsconfig.test.json tools_node/sim-academy-run.ts \
  --runs=10000 --seed=base --policy=random,greedy,mood --out=temp/sim.csv
```

參數寫 `--k=v` 或 `--k v`。彙總 JSON 一律印到 stdout；耗時印到 stderr。

## 參數

| 參數 | 預設 | 說明 |
|---|---|---|
| `--runs` | 200 | **每個策略**的局數 |
| `--seed` | base | 主種子；第 i 局用 `<seed>-i`。各策略第 i 局是同一個學生、同一個引擎種子，可配對比較 |
| `--policy` | random,greedy,mood | `random` 隨機選課；`greedy` 補最低項；`mood` 心情低於 `--rest-mood` 就休息，否則補最低項；`rainbow` 彩圈優先；`expert` 高手（見下）；`player` 合理玩家（見下）；`mood` 舊版保留不動 |
| `--rest-energy` | 35 | 精力低於此值就休息（所有策略都套用） |
| `--rest-mood` | 30 | `mood` 策略的休息門檻；`expert` 的外出門檻 |
| `--midterm-goal` | 無 | 只在 sim 記憶體內把期中五項總和門檻改成此值（門檻敏感度用），不改 json |

`expert`（高手）規則：精力低於 `--rest-energy` 才休息；最近 6 次訓練失敗率 ≥ 50%（至少 3 筆）才休息，心情低本身不休息；心情低於 `--rest-mood` 且本季未外出時先外出（一季最多一次）；期中前且五項總和未達門檻時練「彩圈數×1000＋加成％」最高的屬性，其餘練最低屬性。

`player`（合理玩家）規則（只用畫面看得到的資訊）：依序為 精力低於 40 → 休息；受傷中 → 保健室（休息）；心情標籤為「低落」且本季未外出 → 外出（一季一次）；其餘練習列中「預計成長」（畫面 +N）最高的一項，風險標示「高」的不選（全部高則在全部裡選）。預計成長與風險用 `getAcademyCourseCards`（與練習卡同源）。另輸出 `paceBehind`：各期中回合（1～18）五項總和低於進度線（起點＋（門檻－起點）×回合÷18）的局比例。

`--injury-energy on\|off`（預設 off）：只在 sim 記憶體內開啟「受傷依練習前精力」（`ACADEMY_INJURY_ENERGY`），不改 json。
| `--student` | random | `random`（generals.json 雙親平均 × EP 抽子嗣）、武將 id（用他現在的五維當開局），或 `str,lea,int,pol,cha` |
| `--mentors` | xun-yu,guo-jia,chen-qun | `id[:R\|SR\|SSR[:專長]]` 逗號分隔，最多 3 位；`none` 不帶。專長預設取該武將最高屬性 |
| `--rarity` / `--bond` | R / 0 | 教官預設稀有度、開局好感 |
| `--age` / `--origin` | 15 / none | 入學年齡（校內事件只抽 15～18）、出身 `biological\|orphan\|reborn` |
| `--event` | random | 打斷點選項（季事件、校內事件、賭一把、期中方針、弱冠禮、清談事件 A/B）：`random\|first\|last` |
| `--outing` | season | 每季第一次能外出就外出；`off` 不外出 |
| `--recuperate` | 0 | 精力低於此值先試養生（0＝不用） |
| `--camp` | auto | 第 19～23 回合精力夠就開始夏訓；`auto` 隨機方針，或 `WEN\|WU\|YOUXUE\|BALANCED\|off` |
| `--festival` / `--lineage` / `--canteen` | on / on / off | 風華祭大賽、傳承爆發（教官當傳承師）、食堂推薦菜 |
| `--alloc` | lowest | 期末加點：`lowest\|highest\|even\|none`（每項上限 30） |
| `--enable` | 空 | 打開預設關的玩法，逗號分隔（見下） |
| `--out` | 無 | `.csv`（另寫 `.summary.json`）或 `.json`（含參數、彙總、每局） |
| `--score-histogram` | 無 | 目錄路徑。每策略寫 `hist-<策略>-<期中門檻>.json`：期末 ratingScore（取整數分）→ 次數，不寫逐局；可與 `--out` 並用 |

## 預設關的玩法

`--enable=aptitude,hidden,secret,summer-grad,support-bond`。只改記憶體裡的旗標，不寫檔。

- `aptitude` 五維適性；`hidden` 隱藏事件；`summer-grad` 夏訓／結業事件併入事件池。
- `secret` 奧義事件：另外會在入學時帶 `secretEvents`，正式入學流程目前沒帶，所以只開 json 旗標在遊戲裡仍不會發生。
- `support-bond` 支援卡羈絆事件鏈：以教官 id 當 bondKey，只有資料表裡有該 id 的鏈才會觸發。

照產品設定本來就開、不用參數的：校訓、賭一把、頓悟、跨季連鎖事件、五段心情、受傷、疲勞、天賦覺醒、季初戰法機遇、清談大會、勁敵。

## 每局輸出欄位

- `run, policy, seed, studentId`
- `start_*` 開局五維；`grad_*` 結業結算後、加點前；`str lea int pol cha` 加點後的最終五維；`total` 最終五維和
- `ratingScore, grade` 遊戲的結業評級（加點前決定）；`gradeAfterAlloc` 用加點後五維重算，僅供參考
- `midtermMet`；`mood` 結業心情；`moodAvg` 每次訓練／休息後的平均心情
- `events` ＝季＋校內＋賭一把＋清談事件＋夏訓事件＋隱藏＋奧義；後面分欄列出，`debates` 清談次數另計
- `trains, failures, rainbows, rests, outings, recuperates, rivalWins, camp`（空白＝沒趕上夏訓）`, festivalRank, allocPoints, allocUsed`

彙總按策略分組：局數、評級分布、期中達標率，以及各指標的平均、p10/p25/p50/p75/p90、最小、最大。

## 沒模擬到

- 只有潁川書院（正式入學流程也只開這一院）。幽州等學府的專屬機制沒接。
- 清談選牌用引擎的 `autoInteraction`，不是玩家最佳解；手牌滿時的換牌不處理。
- 學識點中途買戰法、知識商店設施升級、結業商店：不買。所以期末加點點數是上限值（實際買了戰法會變少）。
- 好友借卡與支援編組畫面、外出相遇候選名單（`outingEncounterCandidates`）、外出地點選擇。
- 先祖遺風／傳奇教官、祖父母傳承爆發、父母因子與戰法提示傳承、家學跨屆、屆次傳承、宗族聲望、主修偏好、挑戰詞綴、季挑戰、羈絆戒。
- 教官的戰法提示候選（支援卡 `hintTactics`）沒帶。
- 期末奧義解鎖（模擬學生沒有固有／專屬技能）。
- 反 SL 與存檔往返。

## 耗時

本機（同時有別的工作）約每千局 40 秒；一萬局單一策略約 6～7 分鐘，三個策略約 20 分鐘。
