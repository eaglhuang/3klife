# 事件補丁（v66）進度：延後中（依協調者指示，2026-12-27）
**第 1 年帶入第 2 年春夏：實測 0 次**（一般 2160 局＋加壓 640 局）。理論上可能（第 1 年的行刺 −10／邊境挑釁 −3 可讓緩衝失效），此樣本未出現；樣本只含第 1 年秋出手的幾種玩法。

## 玩家沒選擇就扣交情
- war_declare_formal −25、war_declare_grievance −20（第 2 年起）
- war_player_border_probe −3、assassination_player_attempt −10（任何年份）
- 美女大會名次靠後 −3：我方人選由程式自動挑（只在秋季，不落在緩衝期）。未改
- 盟友 AI 背盟（需已結盟、軍閥型、我方兵弱）。未改

## 已做
- WorldStageDirector.ts：season 4、5 不抽上列前四件（fix.patch 含新測試，對 76cb31fa8b）。
- 同一組加壓 640 局（2175a24b3）：第 2 年春夏被沒打過的來攻 修前 1 → 修後 0；一般 2160 局 0 → 0。
- 新測試紅轉綠；WorldStage／提親／事件目錄相關套件 33 過 0 敗。
- tsconfig.test.json 0 錯；全 assets/scripts 的 TS2304／TS2552 為 0。
- 連帶影響：第 2 年春不再宣戰，宣戰冷卻起點往後移，第 3 年的抽籤結果可能與修前不同（規則未改）。

## 下一步
1. 全套 test:unit 被中途停掉（未完成、無結果），需重跑並和基底比紅燈。
2. fix.patch 尚未對乾淨樹跑 git apply --check（2175a24b3 上的同一段程式碼已套用成功，不含測試檔）。
3. 可選擴大版 diff 未產出：NEWCOMER_BUFFER_SEASONS 改為 [0,1,2,3,4,5]（測試需一併調整）。
4. 工作樹 wt-ev、wt-ev2 保留（內有 node_modules 軟連結，移除時一併刪）。
