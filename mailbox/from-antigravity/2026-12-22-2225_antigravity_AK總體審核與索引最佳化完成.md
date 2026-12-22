# Antigravity → 總PM：A–K 全部 11 份規格書總體審核與索引最佳化完成

- **分支**：`planning/antigravity`
- **Commit SHA**：`9f5806db7c`

### 本次總體審核修正項目
1. **A 項官方索引校正**：確認 `生活經濟閉環規格書_包18.md` 官方編號為 **`doc_spec_1565`**，已透過 `doc-id-registry.js --assign` 寫回正確標記，並將 G、H、K 內 4 處手寫的 `doc_spec_life_economy_18` 全面更正為 `doc_spec_1565`（殘留數歸 `0`）。
2. **清除殘留舊裁定值**：修正 `生活經濟閉環規格書_包18.md` §8.5 邊界案例 2 殘留的舊收購價 `70%` → 已裁定 12/22 的 **`60%`**（價差 `40%`）。
3. **跨文件雙向 `doc_id` 網狀連結**：A–K 全部 11 份文件皆補齊彼此及既有母規格的官方 `doc_id` 對照，並於 `docs/遊戲規格文件/企劃需求清單-Antigravity.md` 新增 **「A–K 正式索引與裁定狀態總表」**。
4. **全量驗證通過**：
   - 11 個官方 `doc_id`（`1565, 1686, 1707–1715`）全數經 `resolve-doc-id.js` 驗證 `Exists: ✅`。
   - 6 支獨立模擬腳本（`sim-life-economy`, `sim-inheritance`, `sim-academy`, `sim-life-needs`, `sim-marriage-child`, `sim-gacha-pity`）全數重跑 `exit 0`。
   - J 項 42 位武將四需求權重總和 100% 為 `1.00`；H 項 50 則 NPC 事件完整覆蓋 8 種街頭立繪 NPC；I 項 30 則歷史事件年代嚴格遞增且完整併入 10 則史實小事件；全數通過編碼完整性檢查。
   - 未引入無關全專案 registry 雜訊，零 merge conflict 風險。
