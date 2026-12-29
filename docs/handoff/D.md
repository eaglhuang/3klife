# D 線交接（存檔／雲端 QA）

## 進度與最後提交
- 本檔所在分支：`cloud/D-quality`。本次推上後的最新提交 SHA 見分支 HEAD（推送後回報隊長）。
- 前一個推上的提交：`b4361216e9`（A 合併前清單＋B v67 瘦身一頁）、`ae0758372e`（r36 城記錄稀疏化）。
- 換存檔驗收：腳本與樣本已入庫於 `tools_node/cloud-sim/`；修正補丁見下。

## 補丁狀態（底一律用完整 40 碼）
| 補丁 | 底 | 狀態 |
|---|---|---|
| `docs/patches/r41-swapacc-fix.patch`（只含 assets 與 tests） | `d07f168715aa4546014518d46d51eb732055b6a3`（r41） | 完整；修前紅、修後綠；全套 25560 pass。未推到 r41 分支，待隊長決定 |
| `docs/patches/r36-city-sparse.patch` | `edeaea6abb885610b616d54c4ce7caedd9297078`（r36） | 完整；全套 25475 pass；已推 |
| `docs/patches/r35-hint-and-clear.patch`（重開提示＋清空間純函式，未接線） | `a3dc1db14b51b985ec7dd13d08487267f133ee88`（r34） | 完整；未接線（0158 停止接線） |
| `docs/patches/save-series-r29/*.patch`（五件依序） | `2572e98dde009f63f106523003422014a06f7cd7`（r29） | 完整；全套 25304 pass；待合併 |
| `docs/patches/fields-base-r32*.patch` 與 `r33/r34-inc` | r32 起，依序增量 | 增量；需依序套用 |
| `docs/patches/restart-confirm-r18.patch` | r18 | 暫緩：UIUX 歸屬未定 |
| `docs/patches/save-guard-r18.patch` | r18 | 已由隊長整合 |
| `docs/patches/heir-arts-r13.patch` | `fbad04cdd935c3573ea206fd77100ba054623615`（r13） | 預設關閉（`?heirArts=1`） |

## 還沒做完或要注意
- 八欄超 8KB 的最壞情況仍有爭議，已報總 PM；目前最壞占 5MB 上限約 0.4%，但整份存檔的其他根欄位尚未實測。
- 換存檔驗收的紅項以「舊版就有」或「既定改名」判定後，腳本已改為「與舊版相比沒有新增才算紅」；若要恢復嚴格模式，見 `docs/reports/swapacc-verdicts.md`。
- 「同局讀較舊的同局存檔仍保留首戰旗標」是已知殘留，與 PROG-2-11004 設計無法區分，未改。
- 勸教官「每季一次」目前只存在記憶體，讀檔即清空，同季可再勸一次；不能塞進既有欄位，需總 PM 裁定是否加欄位。
- 名聲已領上限 200（SaveExtraFields.ts:44）。
- intelBought 只存本機，三層擋住，伺服器無此鍵。
- 紅欄（沒有明確裁定紀錄）：cityDev 城規模段、intelBought、falseIntel、progressSeq、pristine、heirCards、unificationSeen、missionSave 的 injure 事件。詳見 `docs/reports/premerge-list-b.md`。

## 測試怎麼跑
- 型別檢查：`npx tsc -p tsconfig.test.json --noEmit`（主 tsconfig 不跑測試）。
- 全套（一次一個，約 10 分鐘）：先 `pgrep -af TestRunner` 確認沒有在跑，再 `I18N_BASE_REF=<底的完整 SHA> timeout 1200 npm run -s test:unit`。
- 換存檔驗收：`tools_node/cloud-sim/accept.sh <SHA 或工作樹路徑>`。結束碼 0 無紅、1 有紅、2 執行失敗。總表寫在「倉庫上一層/cloud-sim-work/runs/<編號>/summary.md」。
  - 需要：`node_modules` 用 `cp -al` 硬連結複製（禁 symlink，見 CLAUDE.md:68）；舊版代理預設 `d485a21e5e`（v65），需先 fetch。
  - 樣本：`tools_node/cloud-sim/samples/{d485a21e5e,131458dc39}/fresh.json`（開局）。第 3 年、第 10 年樣本未入庫（體積大），用 `tools_node/cloud-sim/gen-samples.ts` 重產。
- 全域檢查腳本沒有通過時，先確認是否為 base 既有的紅（例如 `tests/scene-smoke/run.ts` 的 import、部分 ESLint 警告）。

## 踩過的坑、不能碰的檔
- 不要用 symlink 掛 `node_modules`；從 `$S/3klife/node_modules` 複製，不要從 `$S/node_modules` 複製（那本身是 symlink）。
- git push 被代理擋，改用 mcp_push；不要重試被擋的 push。
- 不能碰：`UltCutinOverlay.ts`、學府檔（AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout）、`RuleVersion.ts`、主翻譯檔、`SAVE_VERSION`、價格與付款、`BattleButtonStyle`、`TigerTallyComposite`、`TallyPhoneFace`、`TallyCardStyle`、培育院院子銜接、大街換季底圖、tools_node astc。
- UIUX 歸屬：帳號與存檔畫面、設定的重開對話框。不要直接改。
- 不寫武將台詞。新檔不附 `.meta`。彈窗與按鈕用 `ui/kit` 共用元件。
- 安全相關事項已私下處理，不寫進任何檔案、報告、提交或分支。

## 封存後會消失的東西（清點）
- 已推上：本檔、所有補丁與報告、換存檔驗收腳本與小樣本。
- 只在本機、未推：
  - 本機分支 `cloud/r41-swapacc-fix`（提交 `e4c8591f8a`）。內容已以補丁與腳本形式推上；原分支基於 r41，直接推會帶進大量無關檔，所以不推。
  - 第 3 年與第 10 年樣本（`out/fx/gensamples/`）。體積大，可由 `gen-samples.ts` 重產，不推。
  - 各種輸出與快取（`$S/out`、`swapacc/runs`、`cloud-sim-work/jscache`）。可重產，不推。
- 被擋的推送：無已知清單。`git push` 被代理擋是既有限制，已改走 mcp_push。
