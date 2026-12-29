# dc-89：公開預設原樣驗收、四個開關與圍城短情境（r44）

對象：cloud/v66-r44（e900e370a5e2d7ce5d03ab5f23c5b95da649847a）。

## 1. 驗收組成改為
主驗收 40 局＝公開預設原樣 10（種子 1～10）＋舊路徑全關 10（種子 11～20）＋全開 20；加跑 8 局不變。補丁 dc-89 疊在 dc-84、85、86、88 上。

已跑（r44）：公開預設種子 1～4、只開 cityTribute 4 局，全過（結束碼 0），第 10 年存檔 606～616 KB，每局約 3.5 分。48 局完整版未跑（等總PM SHA）。公開預設組沒有另做弄壞測試。
公開預設組不動任何遊戲開關；種子 4、9 只是腳本按法不同（TEN_FY）。

## 2. 四個開關短情境（tools_node/cloud-sim/scenarios/，都結束碼 0）
| 開關 | 開 | 關 |
|---|---|---|
| rumorHold | 信了假消息的勢力本季不來（大地圖開、關都驗） | 照樣來 |
| eraCities | 城表上玩家占多數城時不重排 | 舊規則在年度季重排，城表上玩家 50 城變 0 |
| tallyReclaim | 傳承卡武將退役，虎符收回、提示一句 | 仍持有 |
| vacatePosts（cityTribute 開） | 被擒即卸官職，釋放不復職，可派他人 | 官職保留（F2），存讀、釋放後仍在 |

走不到的情況：tallyReclaim 只有「退役」和「讀檔」會收回；被俘、陣亡不收回。退役一律成為傳承卡，所以沒有「非傳承卡持符退役」。
vacatePosts 關著時，縣令和太守仍在被擒當下清空（GameSession.ts:14046-14047，不看開關）。

## 3. 圍城情境 scenarios/siege.ts
條件是情境湊的：每季把諸侯邦交設 -30、兵糧補足、清休整、諸侯互結盟、丟掉的玩家城補回；宣戰與結算仍由遊戲做。

| 一局 5 場 | 公開預設 | 只開 rivalGrowth（SIEGE_PREVIEW=1） |
|---|---|---|
| 聯手圍城 | 2 | 2 |
| 起始城被圍且沒丟 | 2 | 3 |
| 不應戰丟城 | 0（走不到） | 1 |
| 結束碼 | 1（只因上一列） | 0 |

公開預設走不到「不應戰丟城」：防守仗到期一律撤軍，只有 rivalGrowth 開才丟城（PlayerSiegeLoss.ts:18-23）。看起來是規則設定，不是程式沒走到。
十年局來攻少的原因（讀碼判斷，沒有逐項實驗）：沒人守的仗打滿 6 季才撤，攻方算敗、休 10 季，一輪約 16 季。這些情境沒有併進 accept.sh。

## 4. 要裁
1. eraCities 關（公開預設）時，舊規則重排會清掉城表上玩家占的城。觸發要最強諸侯領土 ≥ 九成（分母不含玩家攻下的城）。十年正常局能不能走到沒有實測。要不要預設開？
2. 公開預設不應戰不丟城，是否就是要的規則？

## 5. 寫測試時注意
GameSession.setRivals 只要有存檔服務就寫檔（不看 autoSave）。讀檔端先呼叫它會蓋掉存檔。實際遊戲會不會在讀檔前走到，沒有查。

## 跑法
在套好補丁的工作樹把 scenarios/ 放進 tools_node/cloud-sim/，逐檔：
`TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/scenarios/<檔>.ts`
型別檢查（情境檔納入）0 錯。
