# Q 頭像製作範本與角色提示詞

本文件整理十位武將 Q 頭像批次的可重複流程。圖像使用內建 image_gen 分角色生成，再以透明 alpha 輪廓等比縮放至 512×512 畫布；不可把整批角色塞在同一個生成提示裡。

## 共用規格

**整批畫風鎖定：** 同批男女頭像共用相同頭部／臉部比例、畫布佔比、眼睛相對臉寬的比例與間距、輪廓線粗細、描線完整度及上色光影方式。不要把女性畫成柔光大眼、男性畫成窄臉寫實。差異只放在角色髮型、可見服裝、表情與身份飾物。新批次先做一男一女基準圖，PM 確認後再做其他角色；兩張基準未確認前，不批次生成其餘圖。

**來源畫風基準（PM 2026-11-28 裁定）：** 以 `source/` 內既有戰場 Q 版武將作為頭臉比例、眼型、眼睛相對臉部大小、線條、色塊、陰影與光影參考。男女新稿沿用相同視覺語言，不把女性轉成大眼動漫或柔光插畫。角色差異以人物氣質、髮型、髮飾與可見領口呈現；不可複製來源人物的臉、專屬髮型、盔甲、配色或裝飾。先重畫一女一男兩張基準，附左 source／右新稿對照，PM 確認後才製作其餘角色。
**女性 Q 頭表情（使用者 2026-11-28 指示）：** 女性可以用更萌 Q、柔美或含蓄嫵媚的眼神與表情呈現性格：眼瞼曲線稍柔、眼神高光清亮、眉尾放鬆、微笑自然，腮部可有淡暖色。有最新核定立繪時，先依縮圖參照該角色膚色冷暖、眼妝濃淡與唇色，再調整 Q 頭的眼神高光、眼尾妝感及唇色；不可替每位女性套用同一組粉色眼影或紅唇。沒有核定立繪時，依角色設定與主色設計。這些變化用表情與局部妝感表達，仍須維持 source 基準的眼睛相對臉部尺寸、輪廓線、陰影形狀和整體渲染方式；不可擴成超大動漫眼、娃娃臉或厚重妝容。

- 畫面：單一角色的 Q 版頭像，頭部與完整髮型、頭冠、髮飾皆在畫面內，裁切至下巴或極窄的頸口邊緣。
- 背景：要求真正透明的 PNG，保留 alpha 通道；不要場景、邊框、文字、投影或額外道具。
- 視角：正面至輕微三分之四側轉，雙眼仍清楚且與觀者有交流；避免證件照感或過度側臉。
- 置中：以臉與顱部的頭部外框為主，左右置中；冠飾、髮束和髮飾完整保留，不因量測置中而裁切。
- 比例：512×512 畫布上，頭部主體輪廓寬約 70%（約 350 px），左右置中、下緣使用共同基準線；等比縮放，不拉伸。長辮、高聳髮髻、武器與獨立飾物不納入頭部寬度測量，但要完整保留；頭飾較高時向上延伸，不縮窄或裁切。冠帽與頭巾採貼合頭型的緊湊比例，不得過大過高或搶過臉部焦點。
- 風格：清楚、精緻的遊戲角色插畫，Q 版表情但保留成熟五官層次；頭髮絲束、眼神、布料與金屬光澤各自可辨，光影柔和而有體積。
- 角色差異：每位武將使用獨立提示詞，確保年齡氣質、髮型、冠飾與主色有辨識度；不要生成身體、手、武器或與頭像無關的物件。

## 可複用提示詞骨架

> Create one standalone polished 2D Q-style head portrait of [CHARACTER] from the Three Kingdoms, with a genuinely transparent background. [AGE / PERSONALITY / EXPRESSION]. [HAIR DESIGN / HEADPIECE / DISTINCTIVE ACCESSORIES]. [CHARACTER-IDENTITY PALETTE AND MATERIAL DETAILS]. Slight frontal or three-quarter head turn; both eyes remain visible and engaging. Keep the head silhouette horizontally centered and fully visible with transparent margins. Crop at the chin or only a very narrow collar edge. Premium detailed game illustration, expressive mature Q proportions, clear facial planes, finely rendered hair, soft dimensional lighting, crisp metallic and fabric details. No torso, hands, weapons, unrelated props, text, frame, scenery, cast shadow, or background. Transparent PNG.

## 本批十位角色的識別設計

| # | 武將 | 提示詞識別重點 |
|---:|---|---|
| 01 | 孫尚香 | 深栗色髮、朱紅絲帶與俐落的青銅／銀色武者髮飾；眼神明快有英氣。 |
| 02 | 大喬 | 玫瑰栗色長髮、花朵與珍珠髮飾；成熟溫婉、端雅。 |
| 03 | 小喬 | 深棕髮、淡藍成對髮簪與短飄帶；神情靈動，與大喬的花珍珠設計明確區分。 |
| 04 | 黃月英 | 粉玫瑰色現代感短鮑伯髮、古代髮帶；小型照明燈與單側半框放大鏡設計需貼近鬢角，不能遮眼。 |
| 05 | 貂蟬 | 深紅棕髮、古金與暗玉髮飾；氣質從容嫵媚，裝飾精緻但不遮臉。 |
| 06 | 魯肅 | 沉穩敏銳的文士神情、整齊短鬚、玉綠色文士頭巾；溫厚而有判斷力。 |
| 07 | 司馬懿 | 成熟耐心的謀士、狹長沉著的眼神與若有似無的笑意；炭黑髮帶銀灰鬢角，黑紫小冠與克制銀飾。 |
| 08 | 周瑜 | 青年統帥的自信沉著；深棕束髮、緊湊的朱紅古金冠飾，搭配暖紅、古銅與象牙白。 |
| 09 | 劉備 | 仁厚成熟、眼神慈和而堅定；深髮、克制的象牙白古金王冠、整齊短鬍鬚，暖白金與少量深藍。 |
| 10 | 趙雲 | 年輕俊雅、清朗勇毅；深髮、銀藍小型武者頭盔／頭帶與一支小藍羽飾，精緻冷銀高光。 |

## 製作與自檢流程

1. 一位角色呼叫一次 image_gen，明確標示透明背景與該角色專屬識別設計；不以同一提示的多張變體代替不同角色。
2. 生成後先以 125 px 縮圖檢查完整輪廓、頭飾、表情與置中；若細節不足，才升到 250 px。不可直接檢視大圖。
3. 將來源轉為 RGBA，以 alpha bounding box 裁出完整主體，再等比縮放，使頭部主體輪廓寬約 350 px；水平置中並套用共同下緣基準線。不可拉伸、裁掉髮絲、冠飾或羽飾；長辮及高聳髮髻不納入頭部寬度量測。
4. 以機器檢查成品尺寸、RGBA、透明像素與不透明主體；檢查十張檔名與工單清單一致。
5. 製作十張縮圖拼版供審稿，透明圖像在中性底色上呈現；拼版是審稿輔助，不取代原始 512×512 檔案。

## 本批檔案

- `assets/resources/sprites/generals/qhead/sun_shangxiang_qhead.png`
- `assets/resources/sprites/generals/qhead/da_qiao_qhead.png`
- `assets/resources/sprites/generals/qhead/xiao_qiao_qhead.png`
- `assets/resources/sprites/generals/qhead/huang_yue_ying_qhead.png`
- `assets/resources/sprites/generals/qhead/diao_chan_qhead.png`
- `assets/resources/sprites/generals/qhead/lu_su_qhead.png`
- `assets/resources/sprites/generals/qhead/si_ma_yi_qhead.png`
- `assets/resources/sprites/generals/qhead/zhou_yu_qhead.png`
- `assets/resources/sprites/generals/qhead/liu_bei_qhead.png`
- `assets/resources/sprites/generals/qhead/zhao_yun_qhead.png`
