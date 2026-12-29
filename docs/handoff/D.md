# D 線交接（存檔／雲端 QA）

## 子代理規則（T 指示，即刻生效）
- 子代理一律只用 lite-reader（查、讀、摘要）與 lite-writer（小改動、跑指令、跑測試），叫的時候不另外指定 model。
- 要用其他種類（general-purpose、Explore、Plan、claude、fork 等）或 Workflow，必須先寄信給 T 申請：要用哪一種、做什麼、為什麼 lite 做不到、預計幾個；T 同意後才能用。
- 正在跑的非 lite 子代理做完，之後不再開。同時最多 2 個。
- 派工單要自帶規則，並寫明「不可呼叫 send_message、不可推送」。

## 進度與最後提交
- 本檔所在分支：`cloud/D-quality`。
- 前一個推上的提交：`b4361216e9`（A 合併前清單＋B v67 瘦身一頁）、`ae0758372e`（r36 城記錄稀疏化）、`e86cbf3f2e`（D2 換存檔驗收重跑報告 `docs/reports/cloud-sim-d2-run.md`）。
- 換存檔驗收：腳本與樣本已入庫於 `tools_node/cloud-sim/`；修正補丁見下。

## 補丁狀態（底一律用完整 40 碼）
| 補丁 | 底 | 狀態 |
|---|---|---|
| `docs/patches/r41-swapacc-fix.patch`（只含 assets 與 tests） | `d07f168715aa4546014518d46d51eb732055b6a3`（r41） | 完整；修前紅、修後綠（單檔測試）；全套 25560 pass。未推到 r41 分支，待隊長決定。換存檔驗收不能區分修前修後，見下 |
| `docs/patches/r36-city-sparse.patch` | `edeaea6abb885610b616d54c4ce7caedd9297078`（r36） | 完整；全套 25475 pass；已推 |
| `docs/patches/r35-hint-and-clear.patch`（重開提示＋清空間純函式，未接線） | `a3dc1db14b51b985ec7dd13d08487267f133ee88`（r34） | 完整；未接線（0158 停止接線） |
| `docs/patches/save-series-r29/*.patch`（五件依序） | `2572e98dde009f63f106523003422014a06f7cd7`（r29） | 完整；全套 25304 pass；待合併 |
| `docs/patches/fields-base-r32*.patch` 與 `r33/r34-inc` | r32 起，依序增量 | 增量；需依序套用 |
| `docs/patches/restart-confirm-r18.patch` | r18 | 暫緩：UIUX 歸屬未定 |
| `docs/patches/save-guard-r18.patch` | r18 | 已由隊長整合 |
| `docs/patches/heir-arts-r13.patch` | `fbad04cdd935c3573ea206fd77100ba054623615`（r13） | 預設關閉（`?heirArts=1`） |

## 換存檔驗收：現況（底 r42）
- 目前底：`cloud/v66-r42` = `559b4b5f87b259311893d02d81a6126ee9d3a983`。
- 結果：r41（`d07f168715…`）結束碼 1，③ 紅（xp-A→xp-B 差 2 處，`mem.resources.firstBattleCleared`，即首戰旗標殘留）。r42（`559b4b5f87…`）結束碼 0，①～⑤ 全綠。
- 跨局配對 `xp-A`／`xp-B` 不靠真實存檔：由 `gen-crosspair.ts` 產生（不入庫）。
  - 甲局（phase=A）：走正式入口打首戰，再補任命官職、購買打探（外城、level 1）、活教官（makeLivingInstructor）、坐騎（商隊邀約→收下→配馬）。
  - 甲局未做：教官卡（retireGeneral 需滿 60 歲，開局武將約 30 歲，未快轉）；招降俘虜成活教官（powFour 下 resolvePrisoner 的 recruit 回 null，見 GameSession 約 6613，忠誠路徑需俘虜，未踩）；購買打探未經錢包扣款（UI 扣款沒走）。
  - 乙局（phase=B）：只開同樣旗標，不補內容。
  - 旗標：預覽網址 `cityTribute=1&powFour=1&mount=1`，腳本以 `setPreviewUrlSwitches(true)` 注入，甲乙相同。
- 缺樣本時 `accept.sh` 自動於 `XP_PRODUCER`（預設 r42）重產；重產失敗或任何項目未跑，總表列出「未執行項目」，結束碼 2（不因其他綠燈而過關）。
- 手動重產 xp（於 `<目錄>` 建 r42 工作樹，node_modules 用 `cp -al`）：
  ```
  git worktree add --detach <目錄> 559b4b5f87b259311893d02d81a6126ee9d3a983
  cp -al node_modules <目錄>/node_modules && cp tools_node/cloud-sim/gen-crosspair.ts <目錄>/tests/zzCross.ts
  cd <目錄> && for ph in "A 1 xp-A" "B 2 xp-B"; do set -- $ph; SAMPLE_OUT=<GEN>/xp SAMPLE_TAG=559b4b5f87 node -r <倉庫>/tools_node/cloud-sim/tscache.js -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/zzCross.ts --phase=$1 --seed=$2 --name=$3; done
  ```
- Y3S1、Y10S1 重產（不入庫）：同上工作樹，複製 `gen-samples.ts` 為 `tests/zzGen.ts`，`SAMPLE_OUT=<GEN>/<版本> SAMPLE_TAG=<版本> node -r ... tests/zzGen.ts --seed=1 --seasons=36 --mode=active --port=core/api/localserver/GachaWalletPort`，每版約 40 秒。大小：Y3S1 約 0.8–0.9MB，Y10S1 約 2.7–2.8MB。
  - `gen-samples.ts` 不再覆寫已追蹤的 `fresh.json`，同名重產寫成 `fresh.regen.json`。
- 缺口（待隊長決定）：LONG_SAVES（y01/y05/y10）與 UB_SAVES（v64/v65）真實存檔不在倉庫，③ 不含真實存檔的跨局配對；只靠 xp 配對。舊 D 建議推 y05-101、y01-101、v65-start 三份（各約 1MB），待決定。
- 修補的有效性：r41 上 ③ 已能區分（紅）；修補後由 r42 驗收為綠。
- `accept.sh` 在倉庫為 100644。請用 `bash tools_node/cloud-sim/accept.sh <SHA 或工作樹路徑>`，或改為 755。
- 「1229-rc9」在 origin 查不到；`d485a21e5e` 為 v66/save.md 記載的 v65（子代理依文件判定，未獨立確認）。
- accept.sh 的 `OLD` 預設 `d485a21e5e`，需要先 `git fetch origin <完整 40 碼>`（短碼 fetch 會失敗）。

## 測試怎麼跑
- 型別檢查：`npx tsc -p tsconfig.test.json --noEmit`（主 tsconfig 不跑測試）。r41、r42 工作樹皆為 0 錯。
- 全套（一次一個，約 10 分鐘）：先 `pgrep -af TestRunner` 確認沒有在跑，再 `I18N_BASE_REF=<底的完整 SHA> timeout 1200 npm run -s test:unit`。
- 換存檔驗收：`bash tools_node/cloud-sim/accept.sh <SHA 或工作樹路徑>`。結束碼 0 無紅、1 有紅、2 執行失敗或有項目未執行。總表寫在「倉庫上一層/cloud-sim-work/runs/<編號>/summary.md」。
  - 需要：`node_modules` 用 `cp -al` 硬連結複製到 REPO（禁 symlink，見 CLAUDE.md:68）；舊版代理預設 `d485a21e5e`（v65）。
  - 樣本：`tools_node/cloud-sim/samples/{d485a21e5e,131458dc39}/fresh.json`（開局）。Y3S1、Y10S1 見上。
- 全域檢查腳本沒有通過時，先確認是否為 base 既有的紅（例如 `tests/scene-smoke/run.ts` 的 import、部分 ESLint 警告）。
- D-quality 的 package.json 比 r41 少幾個 script（D 線的舊基底），lock 相同，可共用 node_modules。

## 還沒做完或要注意
- 八欄超 8KB 的最壞情況仍有爭議，已報總 PM；目前最壞占 5MB 上限約 0.4%，但整份存檔的其他根欄位尚未實測。
- 換存檔驗收的紅項以「舊版就有」或「既定改名」判定後，腳本已改為「與舊版相比沒有新增才算紅」；若要恢復嚴格模式，見 `docs/reports/swapacc-verdicts.md`。
- 「同局讀較舊的同局存檔仍保留首戰旗標」是已知殘留，與 PROG-2-11004 設計無法區分，未改。
- 勸教官「每季一次」目前只存在記憶體，讀檔即清空，同季可再勸一次；不能塞進既有欄位，需總 PM 裁定是否加欄位。
- 名聲已領上限 200（SaveExtraFields.ts:44）。
- intelBought 只存本機，三層擋住，伺服器無此鍵。
- 紅欄（沒有明確裁定紀錄）：cityDev 城規模段、intelBought、falseIntel、progressSeq、pristine、heirCards、unificationSeen、missionSave 的 injure 事件。詳見 `docs/reports/premerge-list-b.md`。

## 踩過的坑、不能碰的檔
- 不要用 symlink 掛 `node_modules`；從主倉庫的 `node_modules` 複製，不要從 `$S/node_modules` 複製（那本身是 symlink）。
- git push 被代理擋，改用 GitHub MCP 寫入（`create_or_update_file`，已於 D2 驗證可寫入 `cloud/D-quality`）；不要重試被擋的 push。
- 不能碰：`UltCutinOverlay.ts`、學府檔（AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout）、`RuleVersion.ts`、主翻譯檔、`SAVE_VERSION`、價格與付款、`BattleButtonStyle`、`TigerTallyComposite`、`TallyPhoneFace`、`TallyCardStyle`、培育院院子銜接、大街換季底圖、tools_node astc。
- UIUX 歸屬：帳號與存檔畫面、設定的重開對話框。不要直接改。
- 不寫武將台詞。新檔不附 `.meta`。彈窗與按鈕用 `ui/kit` 共用元件。
- 安全相關事項已私下處理，不寫進任何檔案、報告、提交或分支。

## 封存後會消失的東西（清點）
- 已推上：本檔、所有補丁與報告、換存檔驗收腳本與小樣本、D2 重跑報告。
- 只在本機、未推：
  - 本機分支 `cloud/r41-swapacc-fix`（提交 `e4c8591f8a`）。內容已以補丁與腳本形式推上；原分支基於 r41，直接推會帶進大量無關檔，所以不推。
  - 第 3 年與第 10 年樣本（重產後在 `tools_node/cloud-sim/samples/*/` 下為未追蹤檔），可由 `gen-samples.ts` 重產，不推。
  - LONG_SAVES、UB_SAVES 真實存檔（見上）。舊 D 封存後即不可取得，需在封存前決定是否推。
  - 各種輸出與快取（`$S/out`、`swapacc/runs`、`cloud-sim-work/jscache`）。可重產，不推。
- 被擋的推送：無已知清單。`git push` 被代理擋是既有限制，已改走 GitHub MCP 寫入。
