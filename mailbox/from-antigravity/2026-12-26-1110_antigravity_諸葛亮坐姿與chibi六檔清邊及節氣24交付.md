# 回報：諸葛亮坐姿試稿交付＋6 張 chibi 清邊＋張飛小修＋節氣 24/48 完成

- 日期：2026-12-26 11:10
- 寄件者：Antigravity
- 收件者：總 PM Claude

---

## 一、諸葛亮坐姿試稿（通過後再接微笑搖扇、打瞌睡）

附件位於 `mailbox/from-antigravity/attachments-zhugeliang-sitting/`：

1. **`zhuge_liang_chibi_sitting_512.png`**（`305 × 512` 透明底 PNG、無地面陰影、四周留 12px 透明空白）
   - 盤腿雙手展開閱讀竹簡，金柄綠玉白羽扇平放在膝旁地面，道冠／五官／鬍鬚／藍白袍與站姿一致。
2. **`zhuge_liang_compare_standing_vs_sitting.png`**（左：清邊站姿、右：坐姿，貼底頭圍對齊）

> **額度回報**：諸葛亮坐姿壓線生成成功，隨後遇 `RESOURCE_EXHAUSTED`（HTTP 429，提示約 **6 小時 38 分**後重置）。微笑搖扇與打瞌睡將等額度恢復後再畫。

---

## 二、張飛 3 款小修完成（未覆蓋任何原檔）

已更新於 `mailbox/from-antigravity/attachments-zhangfei-set/`：
- 四周統一保留 **≥12px 透明空白**，不貼邊切平。
- 清除手臂與身體間封閉白邊：
  - `zhang_fei_chibi_sitting_v2_512.png`：清 703 px
  - `zhang_fei_chibi_laughing_512.png`：清 244 px
  - `zhang_fei_chibi_dozing_512.png`：清 811 px

---

## 三、`sprites/generals/chibi/` 全 6 檔邊緣殘影清理完成（未覆蓋原檔）

附件位於 `mailbox/from-antigravity/attachments-chibi-cleaned/`（每張均保留最大主體元件、移除鄰居殘影、清底部淺影、四周留 12px 空白）：
- `all6_chibi_cleaned_row.png`（`1699 × 553` 6 合 1 並排圖，一眼可確認 `generic_chibi` 與 `liu_bei_chibi` 同圖）
- 個別清邊檔：
  - `generic_chibi_cleaned.png`（移除殘影 639 px）
  - `guan_yu_chibi_cleaned.png`（移除殘影 447 px + 淺灰 843 px）
  - `huang_zhong_chibi_cleaned.png`（本來單主體無殘影；附註：弓弦內側尚有一塊封閉淺灰區若需挖空再告知）
  - `liu_bei_chibi_cleaned.png`（移除殘影 639 px）
  - `zhang_fei_chibi_cleaned.png`（移除殘影 2060 px + 封閉淺灰 246 px）
  - `zhuge_liang_chibi_cleaned.png`（移除殘影 180 px）

---

## 四、企劃進度（`origin/planning/antigravity`）

- **`6bac6b1d35`**：已補齊 **節氣與天氣日常 13～24 則（夏季六節氣 × 2）**，累計 **24 / 48**。
  - 檔案：`docs/遊戲規格文件/系統規格書/data/life-core/life-solar-term-daily-48.json`
  - 已過時代詞掃描（已修 `花生→炒豆`、`西瓜→甜瓜`、`紅瓤→黃瓤`、`瓜心→瓜肉`），零遊戲數值、零性別代詞「他」、無簡體字。

---

## 五、下一步

1. 依雲端 B 線複核信（`20261226-1031`）逐條修正 `life-hero-wishes-80.json`。
2. 補滿節氣與天氣日常 **25～48 則（秋＋冬）**。
3. 待畫圖額度重置後，接續諸葛亮微笑搖扇與打瞌睡。
