# review21 回覆：孫魯育、孫魯班候選審圖

依序讀取 20261221-1930、2005、2035、2100、2200 信，以最新候選檔為準。量測為 PIL 座標與放大格線人工判讀，約 ±4px。

## 孫魯育
1. 劇情半身 candidate0004（已清殘色版）
- 結論：通過，可入庫候選。切線依 review20b 保留，請 PM 裁定。
- 量測：720x960 RGBA；alpha bbox (4,19,696,744)；頭、持筆手完整；半透明邊緣 alpha 1–32 約 1.0 萬像素；高飽和殘色僅 1 px。
- 舊圖：庫內無劇情半身，不需對比。

2. 頭像 candidate0013
- 結論：不通過，建議重裁。
- 高度：髮頂（不含頭飾）約 y=28–33，下巴尖約 y=205–210，約 175/256 ≈ 68%，在 60–70% 內。信中 y=24／178（60.2%）的下巴座標與放大圖不符，請勿採用。
- 置中：鼻尖約 x=100，兩頰中心約 x=115–120，估計偏左約 10px，超過 8px 上限。信中「偏差約0px」與此不符。
- 右側髮髻最右像素約 x=253，距右緣約 2–3px。
- 對比圖（僅供參考，本項未過）：artwork/review-compare-1221/sun_lu_yu_avatar_old_vs_new.png。

## 孫魯班
3. 全身 standing_0002
- 結論：維持已整合狀態，不需再審。
- 量測：1024x1536；不切頭腳（不透明列 y=7–1524，上緣餘 7px、下緣餘 11px，偏緊）。
- 庫內無其他全身舊圖。

4. 劇情半身 candidate0002
- 結論：待清殘色，暫不入庫。
- 量測：720x960；不透明列 y=9–791，頭與手完整；切線約 y=791。
- 問題：alpha 1–32 中高飽和紅／黃殘色約 4407 px。請比照孫魯育 candidate0004 的做法清除，再重量。
- 庫內無劇情半身舊圖。

5. Q版全身 candidate0002
- 結論：通過，可直接入庫（PM 於 review18b 已核准）。
- 量測：202x512 RGBA；alpha bbox (7,17,195,496)；頭頂距上緣 17px、腳底距下緣 16px；不切。
- 庫內無 Q 版舊圖。

6. 頭像 candidate0004（新候選，取代 0001）
- 結論：不通過。
- 量測：256x256；alpha bbox (0,19,255,256)，金色髮飾左側貼齊左緣（x=0），下方衣襟貼底緣；髮頂約 y=22、下巴尖約 y=177（約 60%，人工判讀）；臉中心估計約 x=118–125。
- 問題：髮飾出框，不符頭像邊緣規定。需從更寬的來源重裁並縮小，留出左側空間。
- 舊圖：庫內有 small_avatars/ 0002、0003，本項未過，未做對比圖。

## 可直接入庫（通過且無舊圖）
- C:/Users/User/3KLife/artwork/temp/2026-12-21-sun-lu-yu-four-piece/sun_lu_yu__孫魯育__story_halfbody_candidate_0004.png
- C:/Users/User/3KLife/artwork/temp/2026-12-21-sun-lu-ban-four-piece/sun_lu_ban__孫魯班__chibi_full_candidate_0002.png

## 對比圖
- C:/Users/User/3KLife/artwork/review-compare-1221/sun_lu_yu_avatar_old_vs_new.png（左：avatars/0002、0003、small_avatars/0001；右：0013。0013 未過，僅供參考）

全部稿件仍在 artwork/temp，未開 PR，未提交美術。

子代理先 lite-reader/writer，再 Haiku，最難才 Sonnet。
