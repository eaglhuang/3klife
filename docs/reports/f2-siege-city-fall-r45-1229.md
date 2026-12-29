# F2：不應戰丟城獨立開關並打開（底 cloud/v66-r45 `88c3175289`）

## 結論：拆開
`rivalGrowth` 除丟城外還帶很多未定案內容，所以新增 `siegeCityFall`（預設開），`rivalGrowth` 維持原樣、預設關。
補丁：`docs/patches/siege-city-fall-r45.patch`（sha256 8679d8582df41f8e42c8e0986061760aebff58a27b543515dbd702cff19319a0）。

## rivalGrowth 的影響（r45 行號）
| 位置 | 玩家感受到的差別 | 定案 | 依據 |
|---|---|---|---|
| GameSession:7180 citiesToRetake、LobbyRivalModel:191 | 被拿的城可奪回、出征優先打 | 跟著丟城，納入新開關 | 總PM 裁丟城 |
| GameSession:7387 _siegeLoss | 不應戰期滿丟城 | 已裁 v66 生效 | 總PM 12/29（T 轉） |
| GameSession:7397、LobbyScene:10288、10377 | 倒數與守城窗文字 | 跟著丟城 | 同上 |
| GameSession:7407、LobbyScene:10283 | 失城通知 | 跟著丟城 | 同上 |
| GameSession:7254 _tickEraShift | 天下大亂改看真實城數 | 未定案 | `eraCities` 預設關；provisional 檔註解與程式矛盾 |
| GameSession:7382、RivalGrowth:89-117 | 諸侯兵糧隨城數成長 | 未定案 | rival-growth.provisional.json「數值暫定」 |
| 同上（霸主） | 目前候選空白，不生效 | 未定案 | 同上「由使用者定」 |
| GameSession:7416 antiHegemon、WorldLordSeason | 群雄反霸結盟 | 未定案 | 兩個 era-rescue 檔說法矛盾 |
| GameSession:7425 hegemonNews | 占城新聞、接壤彈窗 | 未定案 | 門檻 provisional |
| EraRescue:193 playerAllied | 反霸成員標成與玩家結盟，感受未查清 | 未定案 | 查不到 |

後六列仍只認 `rivalGrowth`。

## 舊存檔行為
進行中的圍城會變成可丟城，倒數照原開始季算，不重置。不會進場就丟，要等換季倒數到底。剩 1 季的舊檔，玩家只有倒數與守城窗可以看到，沒有額外預告。

## 測試
- `tests/SiegeCityFall.test.ts`：修前 3 紅，修後綠。
- 改了既有測試：`RivalGrowth` 三處「關著」改用 `?siegeCityFall=0`；`V66Switches`「都預設關」拆出本開關。
- 型別 0 錯，三支守門綠。全套 25627 過、5 略過、1 紅（I18nPermission 基線）。
- 推上去的補丁與跑過測試的版本只差兩處測試訊息用字（「掛勾／掛鉤」），已確認可套用在乾淨的 r45。

## 開關草稿（前一任務，不併）
`docs/patches/drafts/v66-switch-rivalgrowth-draft-r45.patch`：把 `rivalGrowth` 納入 `V66Switches`（預設關）。改預設開：`V66Switches.ts` 的 `rivalGrowth: false` 改 `true`。和本補丁改同幾行，要用需重套。

## vacatePosts 先提醒（第 4 件）
打開後「被擒的人」也會卸職。`GameSession` 的 `_vacateGonePosts` 註解寫「被俘的人保留，等使用者決定」，`V66Switches.ts` 寫併入前先關等裁定。這是未定規則，需要先裁。

子代理：見交件信。
