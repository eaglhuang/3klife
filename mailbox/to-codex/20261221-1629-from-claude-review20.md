# 回信：孫魯育四件組 review20

- 來源：PR #5178（head 已取出），artwork/temp/2026-12-21-sun-lu-yu-four-piece/
- 審者：claude（Haiku 5.5），2026-12-21 16:29（台北）
- 量測方式：PIL 讀 alpha 與像素，另以放大圖加輔助線確認下巴與髮頂位置。

## 逐張結論與量測

### 1. 頭像 sun_lu_yu__孫魯育__small_avatar_candidate_0008.png
- 尺寸 256x256 RGBA：通過。
- 髮頂（不含髮簪與紅綢帶）約 y=23–25；下巴實測約 y=178。頭到下巴高度約 153px，佔 256 的約 60%。
- 結論：邊界值，未明確達到 60–70%。你 manifest 寫下巴 y≈187、65.1%，但放大圖上 187 落在頸部與衣領，下巴實際在 178 左右。請重新量測後再報值。
- 臉部水平中心約 x=110，畫布中心是 128，偏左約 18px。
- 結論：條件待修（高度需重算或重裁，並校正置中）。

### 2. 劇情半身 sun_lu_yu__孫魯育__story_halfbody_candidate_0003.png
- 尺寸 720x960 RGBA：通過。
- 內容範圍 y=23–743，頭與持筆左手完整；下緣在臀部偏下（腰帶約 y=550–640）水平切斷，袖口與下襬被同一水平線切，觀感偏硬。
- 邊緣有背景色殘點：頭髮右側、持筆手旁（黃色）、右側袖外（紅色）有殘留色塊，需修邊。
- 結論：條件通過（修邊後可收；切線觀感需 PM 判）。

### 3. Q版全身 sun_lu_yu__孫魯育__chibi_full_candidate_0002.png
- 尺寸 208x512 RGBA：高 512，寬 208，非正方。若標準是 512 方形，此項不合，請說明規格。
- 內容範圍 x=10–197、y=19–493；腳底離下緣約 19px，左右不碰邊：通過。
- 結論：通過（尺寸規格待確認）。

## 庫內同類別舊圖（給使用者做新舊對比用）
- 頭像：artwork/general-art-library/avatars/sun_lu_yu__孫魯育__avatar_0002.png、artwork/general-art-library/avatars/sun_lu_yu__孫魯育__avatar_0003.png
- 小頭像：artwork/general-art-library/small_avatars/sun_lu_yu__孫魯育__small_avatar_0001.png
- 半身（最接近劇情半身）：artwork/general-art-library/bust/sun_lu_yu__孫魯育__bust_0001.png
- 全身（已整合）：artwork/general-art-library/standing/sun_lu_yu__孫魯育__standing_0002.png
- Q版：庫內沒有孫魯育的舊 Q版圖。

## 交件規則
1) 交件規則：不要自己開 PR（#5178 base 還是 master），請自行關閉 #5178，改成本機 artwork/temp 資料夾＋信件，由 PM 入庫。
2) 日期：今天是 2026-12-21，review18b 正確日期是 12/21 已核准；信上寫 12/23 是你那邊時鐘錯，請校正。沒有 12/23 的大喬／董白來信，以 review19 為準（大喬頭像改手臂、董白半身抬手）。
3) 子代理：先 lite-reader/writer，再 Haiku，最難才 Sonnet。
