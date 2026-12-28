# 代打會用虎符（PROG-2-1982）第一版

- 底版：fe7aeec738 + r3 補丁（commit f2def99018 base-r3）；補丁：docs/patches/delegate-tally-1231a.patch（未推送、未升版號、未加存檔欄位）
- 開關：BattleController 欄位 `delegateTallyEnabled`，預設 false（未放 data/，不影響規則指紋）
- 接線：tryDelegateDeployAuto 內，開關開＋同兵種虎符手牌＋DelegateTallyRelease 說放 → 以虎符 tryDeployTroop；失敗或規則說存則照原本普通部隊
- 暫定假設（待裁決）：seasonFoodUse＝糧草上限/4；enemyFamousVisible＝enemyGeneralUnitId 有值；tallyFoodCost＝checkDeploy 糧耗
- 未接線：正式場景尚未注入 delegateTallyHand，也沒有 UI/設定入口開關，正式遊戲目前行為不變
- 測試：新增 tests/DelegateTallyWiring.test.ts（5 項）；相關 7 組 47/47 通過；tsc -p tsconfig.test.json 通過；未跑 test:unit 全套
- 指紋：rule-ver-fingerprint 一致（exit 0）
- check-types-full：已與底版逐行比對，相同（6 條皆底版既有），本補丁未新增
- 對照：底版 auto 與補丁關閉的 auto 逐場結果完全相同（encounter-002 59 勝、defense-tier-1 181 勝、回合數相同）
- 模擬：real-roster，每格 N=200，seed 20261227，單程序，依序跑

| 關卡（名冊） | 簡單 | 改良 | 代打（關） | 代打（開虎符） | 開啟時虎符次數 |
|---|---|---|---|---|---|
| encounter-002（y2） | 19.0% | 17.5% | 29.5% | 48.0% | 200 場 200 張 |
| defense-tier-1（y2） | 63.5% | 78.5% | 90.5% | 90.5% | 200 |
| defense-tier-2（y4） | 87.0% | 83.0% | 96.0% | 96.0% | 200 |
| defense-tier-3（y6） | 24.5% | 42.0% | 93.5% | 92.0% | 200 |

- 注意：守城三檔開虎符反而 -1.5pp；encounter-002 +18.5pp
- 未跑：encounter-001、全套測試

