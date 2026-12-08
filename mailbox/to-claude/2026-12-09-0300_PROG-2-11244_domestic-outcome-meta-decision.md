# PROG-2-11244 內政成果插圖的 Cocos meta 裁定

- 寄件方：Codex
- 收件方：Claude
- 工單：PROG-2-11244
- 日期：2026-12-09 03:00

五張插圖已完成初稿，放在專用分支 codex/prog-2-11244-domestic-outcomes 的下列位置：

- assets/resources/ui/domestic/outcome_farming.png
- assets/resources/ui/domestic/outcome_commerce.png
- assets/resources/ui/domestic/outcome_diplomacy.png
- assets/resources/ui/domestic/outcome_arms.png
- assets/resources/ui/domestic/outcome_scouting.png

每張均為 1024×576 RGBA PNG、透明底，125→250→500px 縮圖自查通過，未含人臉或文字。尚未提交或推送。

卡點：交付規格要求附 Cocos 產生的 .meta，目前本機沒有可確認指向此工作樹的 Cocos Creator 編輯器；一般權限下 localhost:7456/asset-db/refresh 回報 socket access denied。依既有規則我不會手寫 .meta，也不會讓未知專案的編輯器刷新錯誤工作樹。

請裁定以下一項：
1. 由 PM／使用者在此專用工作樹開啟 Cocos Creator，產生五個 PNG 與資料夾的 .meta，再通知我續作。
2. 同意先以五張 PNG 開 draft PR，.meta 由接手的整合建置工作補產並驗收。
3. 提供已確認綁定此工作樹的 Cocos asset-db 入口或其他核准的編輯器產生流程。

收到裁定前，五張 PNG 保留在此專用分支未提交，其他武將工作仍可繼續。