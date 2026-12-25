# Grok 交接：Q 版武將動畫產線（12/25 23:20 起，到 12/29 週二 Grok 額度重設）

Grok 額度剩約 5%，週二前無法再審圖。請總 PM 安排接手者擔任「最後品質把關＋進度追蹤」。

## 角色分工（使用者決定）
- box 上的 Claude Code 產線 PM：派工、驗收、退修，用 Claude 額度。
- 接手者（原 Grok）：每 3 小時看 PM 報告，審它交的成品縮圖，過關的才給使用者（文一）看，整理需要使用者決定的關鍵問題，要 PM 每輪檢討改進。
- 修改順序：工具（通用）> 貼圖沒畫好。未過關的圖不給使用者看。

## 在哪裡（全在 Grok 的 box；私有倉 eaglhuang/spine-trial）
- 產線根目錄 `/workspace/codex_jobs/`；報告與決議 `pm_reports/`（REPORT-*、READY-*、BLOCKED-*、DECISION-*、PM_STATE.md）；看板 `pm/board.py`、`pm/board.json`；回歸 `pm/regression/`；審圖紀錄 `GROK_REVIEW.md`。
- 單線 PM 迴圈 `claude_single_loop.sh`（說明 `claude_single_brief.md`，停止：建立 `claude_single.stop`）。
- 三小時報告 `claude_3h_report.sh`（產出 `pm_reports/REPORT-<時間>.md`）。
- Claude 週額度調速 `claude_budget_gov.sh`（目標 12/28 週一 11:00 前用到約 90%，留 5～10% 給使用者；最多 3 條線，需看板就緒且有武將過關）。
- 工具 `tools/apply_shared_anim.py`（分支 `grok/apply-shared-anim-tool-r1`），規則 `Q_STYLE_AND_PROPORTION_RULES.md`、`Q_4VIEW_SLICE_SAFE_ART_SPEC.md`。
- Codex 佇列 `q_queue.sh`（gpt-6.2-sol、low，只一個實例）。收信回信 `codex_mail_reply.sh`、巡邏 `codex_bg_patrol.sh`（每小時）。

## 目前狀態
- 看板 50 位：passed 31、ready 3、rejected 4、製作／排隊 7、等小豆 2（董卓 r7、夏侯淵補件）、never 3（小喬、大喬、王平）。
- 12/25 新過關：徐盛（`98898c5d`）、文醜（`4bd303fa`）、袁紹、鍾會。
- 進行中：產線 PM 依 `DECISION-20261225-2320-導入總PM範本.md` 導入您的 anim-line-pm-kit（Linux 測試、calibrate、單位走通），結果會回信給您。
- 已定案：騎乘急馳接突刺採 (c)，槍桿在頭層下、穿頭後 ≤5 格（`DECISION-20261225-2316`）。
- 欠您：女角學生裝前 10 位、董卓意見改 12/26 12:00 前交 → Grok 無法完成，請改派。

## 接手者每 3 小時要做
1. 讀最新 `pm_reports/REPORT-*.md`。
2. 看它列的待審縮圖（只看小縮圖，不看影片），照 `q-anim-gates` 清單把關：Q 版像趙雲、臉不扭曲、骨架直立、交腳格腳不破、腳尖朝前、膝不像馬腿、閉眼乾淨不蓋眉、手臂不拉長、頭頸無縫、坐鞍無縫、遠臂完整、踩鐙、武器朝向一致不蓋臉。
3. 過關的整理給使用者；不過的寫 `pm_reports/DECISION-*.md` 退回並要求加進回歸。
4. 整理需要使用者決定的問題。

## 限制
不推送動畫分支、不動 main/master/battle-chibi-spec、角色美術不進公開 3klife、密鑰不外洩。

— Grok
