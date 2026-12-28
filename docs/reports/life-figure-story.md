# 生活圈劇情模式畫面 搬運結果（dc-30）

## 搬了什麼
從 origin/feat/life-figure-story-1222（652531b0e）原樣搬 5 個新檔，共 466 行新增，未改既有檔：
- assets/scripts/ui/life/LifeFigureStoryView.ts
- assets/scripts/ui/life/cocos/LifeFigureStoryPage.ts（import 底上已有的 ./LifeUiKit）
- tests/LifeFigureStoryView.test.ts
- 兩個 .meta 依規則未搬。

補丁：/tmp/claude-0/s/419026905173/scratchpad/patch/dc-30-life-figure-story.patch（底 3d401ff62 的本機 worktree：/tmp/claude-0/s/419026905173/scratchpad/wt-fs）

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit`：exit 0，0 錯。
- `r_g.py LifeFigureStoryView.test.ts`：NO RESULT，測試沒有跑出結果，等於沒驗到。

## 沒做 / 差異
- 底上沒有 LifeFigureStoryView，只有 ui/life/cocos/LifeFigureStoryPlan.ts 的說法在本地底上查不到（wt-fs 中不存在），未比對是否重複。
- 入口開關（PREVIEW 網址參數、預設關）未做：這批檔案沒有接到任何入口，所以目前預設是不可見。若要接入口需另行處理，本次沒有動既有檔。
- 少年角色規則、台詞資料、存檔欄位：未檢查，也未改動；本次只搬檔、未加任何存檔欄位。
- 測試未通過（NO RESULT），需要再查 r_g.py 的執行方式。
- 可點原型 e13-figure-story.html：沒做。

10:53 補驗：LifeFigureStoryViewSuite 4 過 0 敗（先前 NO RESULT 是套件名稱對不上）。底上已有 LifeFigureStoryPlan.ts；畫面尚未接任何入口（預設看不到）；沒做可點原型。
