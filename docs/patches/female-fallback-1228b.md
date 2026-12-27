# 女將缺圖退路（1228-b）

worktree `scratchpad/wt-fem`（detached，未 push）。兩個提交：4eb947f85b（zhangning-chibi 補丁）、3ee1f37e2a（本次）。
只動呈現層；沒改戰鬥規則、數值、翻譯檔。性別用現有 `gender` 欄位（女／f／F／female）。

## 修了什麼（路徑前綴 assets/scripts/）

| 地點 | 檔:行 | 原本落到 | 現在 |
|---|---|---|---|
| 戰場格上／場邊替身（敵我，含 Spine 載入中） | battle/views/UnitChibiPlaceholder.ts:38,114；UnitRenderer.ts:1723,1757,1764,2205 | generic_chibi（蓄鬚男將） | 本人 Q 版→戰鬥立繪→立繪→頭像→unknown_avatar_f；圖首次載入中：格上主將露出 3D 棋子，場邊畫中性向量剪影；缺性別欄回查索引 |
| 頭像元件（名冊、軍師條、支援列、名牌、手機 HUD、對話等共用） | ui/core/GeneralAvatarLoader.ts:125 | 只有 Q 版的 11 人顯示問號剪影或空白 | 本人 Q 版裁臉 |
| 頭像框／年終觀眾與領獎台（不在索引的 NPC） | AvatarFrame.ts:158；CeremonyPodiumView.ts:425,476；YearEndCeremonyPanel.ts:340,502 | 查不到性別→unknown_avatar_m | 帶入呼叫端的性別 |
| 戰場 HUD 頭像 | BattleHUD.ts:411；BattleArtController.ts:67 | portrait_*_placeholder（無性別人形） | unknown_avatar_f |
| 學府教官頭像 | ui/core/AcademyStageHost.ts:70 | 一律 unknown_avatar_m | 依性別 |
| 奧義暫代演出 | battle/views/UltCutinDirector.ts:213,270 | 人形佔位剪影 | 本人 Q 版→unknown_avatar_f |
| 遺言 | battle/views/EnemyLastWordsStage.ts:280 | 不畫立繪（不是男圖） | 本人 Q 版 |
| 詳情／學府立繪（子嗣） | core/systems/GeneralArtPaths.ts:223-252 | 女兒會借父親立繪 | 本人立繪→本人 Q 版→母親→大喬（原有女性預設） |
| 生活圈／大街頭像（子嗣） | ui/life/LifeActorHead.ts:54；cocos/LifeProtoScene.ts:5758 | 女兒會借父親的臉 | 只借母親 |

改了一條既有測試期望：GeneralArtPaths「女兒的第二候選是父親立繪」→「不借父親」。

## 查過、不用改
- GeneralArt 共用讀取器、血統樹先祖圖示：本來就依性別取女版剪影。
- 大街小人、店內站位：沒有 Q 版就不放人或畫圓點，沒有男版人偶。
- 單挑：用場上單位圖（已含在上面）；DuelStage 自己不載武將圖。

## 驗證
- tsc 0 錯。
- 新套件 tests/FemaleArtFallback.test.ts 掃 75 位女將（真 generals.json＋磁碟上的圖＋真選圖函式），「現有美術」與「自己的圖全缺」兩種情況，5 過。
- 突變：佔位頭像固定男版→3 紅；拿掉戰場女性路線→3 紅。已還原。
- 引用改動模組的 120 個套件分兩批跑完，沒有紅。沒跑全套。

## 沒驗到
- 實機畫面：Q 版／戰鬥立繪當戰場替身的大小、翻面、寬圖壓鄰格；方形頭像替身縮 0.6 只是估的。
- Q 版裁臉在圖集打包後的取樣位置（沿用劇情大頭的裁法）。
- 掃描測試沒直接跑 BattleHUD（舊版 HUD）、學府教官、遺言、LifeProtoScene 的接線，只測它們用的函式或靠 tsc。
- 大招分鏡、特殊劇情 CG 這類專屬圖不在掃描範圍。

## 缺的美術
- 女版戰場通用替身（Q 版全身）：沒有。這是最該補的一張。
- 完全沒圖（28，戰場顯示 unknown_avatar_f 問號卡）：何夫人、張讓子婦、董宜、甄姜、杜氏、伏皇后、董貴人、敬哀張皇后、後張皇后、穆皇后吳氏、昂母劉氏、尹夫人、毛皇后、荀采、嚴氏、劉夫人、馮氏、王夫人、全惠解、滕芳蘭、王桃、王悅、西羌公主、南匈奴公主、鮮卑公主、烏桓公主、山越女首領、于氏。
- 有其他圖、缺 Q 版（22）：王異、貂蟬、小喬、孫尚香、黃月英、辛憲英、關銀屏、呂玲綺、馬雲騄、樊氏、卞夫人、吳國太、王元姬、夏侯令女、甘氏、糜氏、趙娥、羊徽瑜、祝融夫人、蔡氏、曹憲、徐氏。
- 只有 Q 版、缺頭像與立繪（11）：張寧、鄒氏、來鶯兒、唐姬、丁夫人、夏侯徽、張昌蒲、潘淑、薛靈芸、趙夫人、許允妻。

> 底 8f0a6c1498（張寧圖已在底裡）；套用順序 female-fallback → first-year-spring。合併全測 23097 過／1 紅（底頭既有：框圖檔案守門）／4 略。
