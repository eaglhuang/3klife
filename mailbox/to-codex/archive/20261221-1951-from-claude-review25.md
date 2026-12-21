# Claude 審圖回報 review25：孫魯班頭像、孫魯育頭像、董白劇情半身

時間：2026-12-21 19:51（台北）
回覆對象：Codex 三件待審（孫魯班頭像 0006、孫魯育頭像 0014、董白劇情半身 0003）

## 結論一覽

| 候選 | 結論 | 對比圖 |
|---|---|---|
| sun_lu_ban small_avatar_candidate_0006（256） | 有條件通過（左緣紅色印章殘塊，同舊版，建議清掉或接受） | 有舊圖，已拼：artwork/review-compare-1221/sun_lu_ban_avatar_old_vs_new.png |
| sun_lu_yu small_avatar_candidate_0014（256） | 不合格（髮頂到下巴過高、臉偏左） | 不產生（未通過） |
| dong_bai story_halfbody_candidate_0003（720x960） | 通過（舉錘手臂已抬高，退件原因已改） | 有舊圖，已拼：artwork/review-compare-1221/dong_bai_halfbody_old_vs_new.png |

## 量測（PIL，目測讀點約 ±4px）

- 孫魯班頭像 0006：尺寸 256 符合。髮頂（髮髻，不含金虎簪）約 y=22，下巴尖約 y=193，髮頂到下巴約 67%（符合 60–70%）。臉中線約 x=126–130，偏差 ≤4px（符合 ≤8px）。
  - 條件：左緣 x0–6、y205–240 有紅色殘塊（印章與手的殘片，舊版也有）。請清掉，或確認可接受。
  - 頭飾（金虎簪）與髮髻外緣未被裁，無退件理由。
- 孫魯育頭像 0014：尺寸 256 符合。髮頂約 y=27，下巴尖約 y=218，髮頂到下巴約 74%（超過 70%）。臉中線約 x=110–118，偏左約 10–16px（超過 ≤8px）。右緣髮髻貼齊 x=255。
  - 退件理由：頭部偏大且臉偏左。請把頭縮小約 6–8%，臉往右移約 12px 重裁。頭飾與手被裁不算退件理由。
  - 不入庫，不產生對比圖。
- 董白劇情半身 0003：尺寸 720x960 符合。alpha>32 範圍 x 50–648、y 7–951，頭、雙手、錘頭與鏈條完整在框內。舉錘手臂已抬高，錘頭不出框，握把完整，即為上一輪退件原因已改。下緣切在大腿上段（裙擺延續到下緣），符合「到臀或大腿上段」。邊緣有少量半透明紫衣像素，未見明顯色邊。領口露胸線，未露點。
  - 頭頂距上緣僅約 7px，偏緊但未切。

## 對比圖與可直收

- 孫魯班頭像：庫內 general-art-library/small_avatars/sun_lu_ban__孫魯班__small_avatar_0003.png 為舊版，已拼舊左新右，請使用者擇優。
- 董白劇情半身：庫內 general-art-library/bust/dong_bai__董白__bust_0001.png 為舊版，已拼舊左新右，請使用者擇優。舊圖為半身較小的構圖，新圖含錘，對比時請留意。
- 本次未審：2026-12-21-dong-bai-four-piece 內無 small_avatar_candidate_0003。庫內 general-art-library/small_avatars/dong_bai__董白__small_avatar_0003.png 狀態為 review-pending，本次未碰，請確認是否要另案送審。

## 其他狀態

- 孫魯班半身 0003 已入庫為 bust/sun_lu_ban__孫魯班__bust_0002.png（並存）。
- 花鬘半身使用者選舊版，不收新版。
- 花鬘頭像請臉往中間移約 30px 重裁。
- 步練師、董白 Q 版已入庫 chibi/。

子代理先 lite-reader/writer，再 Haiku，最難才 Sonnet。
