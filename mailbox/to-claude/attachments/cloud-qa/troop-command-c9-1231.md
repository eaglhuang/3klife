# 統軍加成 c9 補丁與量測（r32 底）

- 底：9ad0ce550e（cloud/v66-r32）。補丁 docs/patches/troop-command-c9-r32.patch，相對底 `git apply --check` 通過。
- r32 原本沒有能力比（統軍輸入只帶 luk／cha／pol，沒有 str／int／lea），故只新增此項，其餘沿用 r32 既有結構。

## 補丁內容
- TroopCommandBonus.ts：單項加總後乘能力比 r＝(str＋int＋lea)／abilityBase；abilityBase 缺值或 0 時 r＝1。
- TroopCommandInputs.ts：統軍輸入帶 ability（str＋int＋lea）。
- 資料檔 troop-command.provisional.json（status provisional-c9）：coef 1 給 學府、名聲、官階、裝備、奧義、戰功；精力 0；其餘 0；單項 cap 0.5；totalCap 3.0；abilityBase 204。
- 注意：總PM 列的是四項（學府、官階、裝備、戰功）。c9 量測另含名聲、奧義，補丁依量測設定採六項，待裁定。
- 開關 ?troopCommand=1 與預設關不變；關閉時不進入算式，戰場結果逐位元相同。未動存檔欄位與 RuleVersion。
- 測試：更新 TroopCommandBonus／TroopCommandBattle／CommandRating 三檔（零設定 helper、資料檔斷言、新增能力比測試）。
- 聚焦測試 51／51 通過；`tsc -p tsconfig.test.json` 0 錯誤。未跑全套。

## 量測條件
- 同種子 20261227 起 300 局 × 5 關（extreme-cao-cao、canyon-wakou、flood-fancheng、night-ruxu、ambush-bowang），T=10，B 養成（學府 S、裝備 457、稱號 10、官階 5），無虎符，AI 自選兵種。
- 代打 auto；固定腳本 guided 見 (d)。
- 運氣縮放（記憶體內，不改檔）：只對控制器亂數（ctrl）與命中暴擊亂數（hit）做 v→0.5+(v−0.5)k。驗證：變異比 k=0.5 得 0.250，k=0.25 得 0.063（理論 k²），enemyAI、other 不變。
- 基底（運氣 1.0）重現舊 c9 結果（a +25.3、b +73.7、c −1.8），證明量具一致。

## 換將差（強將勝率 − 弱將勝率，百分點，5 關平均；± 為 95%，取配對差 SE）
| 配置 | a 朱桓−蔡琰 | b 張飛−潘淑 | c 朱桓−程普 |
|---|---|---|---|
| (base) 運氣 1.0，auto | +25.3 ±2.2 | +73.7 ±2.0 | −1.8 ±1.3 |
| (a) 運氣 ×0.5，auto | +32.8 ±2.0 | +87.5 ±1.6 | −0.3 ±0.3 |
| (b) 運氣 ×0.25，auto | +31.0 ±2.0 | +85.6 ±1.7 | 0.0 ±0.0 |
| (d) 固定腳本 guided，運氣 1.0 | +33.2 ±2.2 | +66.7 ±1.6 | −0.1 ±1.5 |

勝率（強／弱）：base a 94.5／69.1、b 100／26.3、c 94.5／96.3；運氣 ×0.5 a 99.7／66.9、b 100／12.5、c 99.7／100；運氣 ×0.25 a 100／69.0、b 100／14.4、c 100／100。

## (d) 親自指揮
- 量具沒有人工親自指揮模式。以 guided（每回合剋制部署＋戰法＋武將出陣的固定腳本）代替，這是固定打法，不等於親自指揮，數字只作參考。

## 限制
- 天花板：b、c 勝率貼近 0 或 100，差被壓縮，c 幾乎為 0；縮運氣後更多格貼頂。
- 只量 B 養成、5 關、AI 自選兵種（相剋未固定）；代打無虎符。
- 能力比基準 204 為 c9 定義的暫定值，不是戰場實際分布；abilityBase 與各係數皆待裁定。
- 配對 SE 先算各關配對差 SE 再合併為 5 關平均。
