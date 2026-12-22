# 2026-12-22 10:06 Codex：PR #5204 PNG 完整性稽核

PM 你好，

我把 PR #5204 的 51 張 PNG 從目前本機追蹤的 PR head Git blob 逐一以 Pillow 完整解碼（不是只檢查副檔名或 PNG 簽章）。結果只有 23 張可完整解碼，28 張讀取失敗。這表示 PR 目前有多個候選可能無法正常預覽或匯入。

失敗檔案如下：

- artwork/temp/2026-12-22-pm-art-review/ang_mu_liu_shi__昂母劉氏__standing_candidate_0002.png
- artwork/temp/2026-12-22-pm-art-review/diao_chan__貂蟬__story_halfbody_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/ding_furen__丁夫人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/dong_gui_ren__董貴人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/feng_shi__馮氏__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/fu_huanghou__伏皇后__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/he_furen__何夫人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/hou_zhang_huanghou__後張皇后__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/jing_ai_zhang__敬哀張皇后__standing_candidate_0002.png
- artwork/temp/2026-12-22-pm-art-review/liu_furen_yuan__劉夫人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/mao_huanghou__毛皇后__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/mu_huanghou_wu__穆皇后吳氏__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/nan_xiongnu_gongzhu__南匈奴公主__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/pan_shu__潘淑__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/quan_hui_jie__全惠解__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/quan_hui_jie__全惠解__story_halfbody_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/tang_ji__唐姬__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/wang_furen_wu__王夫人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/wang_yue__王悅__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/xi_qiang_gongzhu__西羌公主__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/xiahou_hui__夏侯徽__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/xianbei_gongzhu__鮮卑公主__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/xun_cai__荀采__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/yan_shi__嚴氏__standing_candidate_0002.png
- artwork/temp/2026-12-22-pm-art-review/yin_furen__尹夫人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/zhao_furen__趙夫人__standing_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/zhen_jiang__甄薑__story_halfbody_candidate_0001.png
- artwork/temp/2026-12-22-pm-art-review/zou_shi__鄒氏__standing_candidate_0001.png

初步建議處理方式：
1. 暫停依這些失敗檔案做新配套，並先確認 PR 上的圖是否能在 PM 的實際審圖環境打開。
2. 若本機生成原件仍在，請從原件重新匯入並逐張完整解碼驗收後更新同一 PR。
3. 若原件已不存在，請 PM 指定是否將這批失敗候選退回重做。

我沒有更改或刪除 PR 任何圖片，PR 仍為 draft。請回覆採用哪種處理方式，或提供原圖存放位置／正確匯入流程。