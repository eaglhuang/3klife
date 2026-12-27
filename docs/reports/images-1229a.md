# 圖片稽核 1229-a（唯讀，HEAD e490c2534）

MB = MiB。「檔案」是磁碟大小，「解開」是寬x高x4（不含 mipmap）。以下路徑沒寫 assets/ 開頭的，一律接在 assets/resources/ 後面。

## 數字來源與對得上的程度
- 「36 組約 33MB」：origin/mailbox 的 66f85cfdc（mailbox/to-claude/20261227-1455-雲端-重複圖檔33MB與戰鬥暫存進度.md、attachments/cloud-qa/dup-images-v64.txt）。量的是 v64 包（1652 張）。附件只列前 25 組。列出的幾乎都是 Spine 合圖；spine/generals、spine/soldiers、spine-shared 被 .gitignore 擋掉（私有倉庫 spine-trial），此 checkout 沒有，**無法驗證，也不能在本倉庫合併**。唯一非 Spine 的 mkt_teahouse_background／teahouse_base，HEAD 已沒有 life/mkt/teahouse/。
- 本倉庫 assets/resources＋bundles 共 1404 張：位元組相同 4 組（多 5 檔、0.56 MiB）；解碼像素相同但位元組不同 0 組。
- 「沒人用的圖示 5 張約 20MB」：就是 resources/icons 的五張兵種圖（解開合計 20.1 MiB，檔案 8.3 MiB）。
- 「過大的圖 15 張」：分支 cloud/D-quality 的 bac4f8a36（docs/reports/oversized-textures-1227.md／.tsv）。

## 表一：重複圖
| 路徑 | 尺寸 | 每份檔案 MiB | 引用證據 | 建議 | 風險 |
|---|---|---|---|---|---|
| bundles/vfx_core/prefabs/{bossAnger/lightUp02, levelUp/lightUp02}.png | 256x128 | 0.025 | UUID@6c48a：bossAnger 那份 angerLight01.mtl:27、angerLight02.mtl:27、bossAnger.prefab:1439；levelUp 那份 lightUp02.mtl:27、leveUp.prefab:747、bossAnger.prefab:747 | 合併，留 levelUp | 低。匯入設定一致 |
| bundles/vfx_core/prefabs/fightBoom/fightLight02.png（同上內容） | 256x128 | 0.025 | fightLight02.mtl:27 | 可併入 levelUp | 中。原圖 mipfilter=none，levelUp 是 linear，取樣設定不同 |
| life/skill-art/popups/{chess_art, riddles}.png | 512x512 | 0.21 | 樣板 popups/<skillId>（core/life/LifeSkillArtPaths.ts:10、skillPopupArtPath）；ChessPlay.ts:30 字串 | 不動 | 合併要加別名對照；像是佔位圖，可能之後換圖 |
| life/skill-art/popups/{music_tea, tea_roast}.png | 512x512 | 0.16 | 同上樣板 | 不動 | 同上 |
| sprites/generals/chibi/{generic_chibi, liu_bei_chibi}.png | 204x433 | 0.14 | generic：battle/views/UnitChibiPlaceholder.ts:7、ui/life/LifeVenueFigureArt.ts:9、tests/FemaleArtFallback.test.ts:195。liu_bei：lobby-hall-screen.skin.json:620 與 chibi/{id}_chibi 樣板 | 暫不併 | 中。要改兩個常數和測試；「通用替身」與「劉備」語意不同 |
| spine 合圖各組（v64 清單） | — | 共約 30 | 私有素材，此 checkout 無 | 到私有倉庫處理 | 未驗證。合併要改 .atlas 的頁名，Cocos 匯入是否吃跨資料夾路徑需實機確認 |

## 表二：沒人用的圖
查法（每張都做）：meta UUID（含 @6c48a／@f9941）在所有文字檔反查；相對資源路徑字串；檔名詞彙全庫比對；樣板字串與目錄字串（tools_node/find-unused-art.js --json，結果 0 張自動可刪、588 張待人工看）；loadDir 呼叫（只有 audio clips、i18n、ResourceManager 通用介面，沒有整包載這些圖夾）。表中「查無」指以上都沒有。

| 路徑 | 尺寸 | 檔案／解開 MiB（單張或合計） | 引用證據 | 建議 | 風險 |
|---|---|---|---|---|---|
| icons/shield.png | 1407x768 | 1.98／4.12 | DeployPanel.ts:467（樣板 icons/…）；場景與 prefab 沒掛 DeployPanel（D 報告） | **已處理**（另有補丁） | — |
| icons/archer.png | 1456x720 | 1.52／4.00 | DeployPanel.ts:467（樣板 icons/…）；場景與 prefab 沒掛 DeployPanel（D 報告） | **已處理**（另有補丁） | — |
| icons/cavalry.png | 1456x720 | 1.64／4.00 | DeployPanel.ts:467（樣板 icons/…）；場景與 prefab 沒掛 DeployPanel（D 報告） | **已處理**（另有補丁） | — |
| icons/infantry.png | 1456x720 | 1.53／4.00 | DeployPanel.ts:467（樣板 icons/…）；場景與 prefab 沒掛 DeployPanel（D 報告） | **已處理**（另有補丁） | — |
| icons/pikeman.png | 1456x720 | 1.58／4.00 | DeployPanel.ts:467（樣板 icons/…）；場景與 prefab 沒掛 DeployPanel（D 報告） | **已處理**（另有補丁） | — |
| life/mkt/bookshop/mkt_bookshop_background.png | 1448x1086 | 2.74／6.00 | 查無（UUID、路徑、檔名皆 0；只出現在 artwork 索引類紀錄或完全沒有）。店景實際載 life/scenes/mkt_bookshop（LifeProtoScene.ts:1226） | 刪 png＋meta | 低 |
| life/mkt/clinic/mkt_clinic_background.png | 1448x1086 | 2.43／6.00 | 查無（UUID、路徑、檔名皆 0；只出現在 artwork 索引類紀錄或完全沒有）。店景實際載 life/scenes/mkt_clinic（LifeProtoScene.ts:1226） | 刪 png＋meta | 低 |
| life/mkt/tavern/mkt_tavern_background.png | 1448x1086 | 2.31／6.00 | 查無（UUID、路徑、檔名皆 0；只出現在 artwork 索引類紀錄或完全沒有）。店景實際載 life/scenes/mkt_tavern（LifeProtoScene.ts:1226） | 刪 png＋meta | 低 |
| life/skill-art/play/boat_pole.png | 256x256 | 0.014／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/ferry_dock_post.png | 256x256 | 0.035／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/fish_shadow_junk.png | 256x256 | 0.017／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/ingredient_chili.png | 256x256 | 0.030／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/ingredient_egg.png | 256x256 | 0.036／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/ingredient_meat.png | 256x256 | 0.045／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/ingredient_mushroom.png | 256x256 | 0.049／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/jade_carving_chisel.png | 256x256 | 0.026／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/jade_core.png | 256x256 | 0.043／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/jade_face_2.png | 256x256 | 0.093／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/jade_face_3.png | 256x256 | 0.088／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/jade_finished.png | 256x256 | 0.068／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/paper_screen_frame.png | 256x256 | 0.151／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/pulp_fiber_patch.png | 256x256 | 0.091／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/river_rock_01.png | 256x256 | 0.063／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/river_rock_02.png | 256x256 | 0.081／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/river_rock_03.png | 256x256 | 0.061／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/river_water_tile.png | 256x256 | 0.092／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| life/skill-art/play/vat_water.png | 256x256 | 0.081／0.25 | 查無。載入端是固定清單（SkillPlayPartArt.ts:33-78 與各 games/*.ts 的 partSprite 字面值），拼不出此名 | 問過美術再刪 | 中。12/16-17 才交付，可能待接線 |
| ui/general-detail-sapphire/dia_archer.png | 144x144 | 0.007／0.08 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/dia_cavalry.png | 144x144 | 0.007／0.08 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/dia_infantry.png | 144x144 | 0.007／0.08 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/dia_siege.png | 144x144 | 0.007／0.08 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/medal_0.png | 156x156 | 0.012／0.09 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/medal_1.png | 156x156 | 0.012／0.09 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/medal_2.png | 156x156 | 0.012／0.09 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/medal_3.png | 156x156 | 0.012／0.09 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| ui/general-detail-sapphire/medal_4.png | 156x156 | 0.012／0.09 | 查無。GeneralDetailSkin.ts:9-50 的清單不含此名（medal_1 同名字串是 life/festival-stage 的另一張） | 問過美術再刪 | 中。12/24 定稿批次剛交 |
| life/help/help_brag_battle.png | 768x432 | 0.89／1.27 | 沒有任何載入 life/help 的程式；但 id 對得上 data/hero-requests.json（如 :284、:457），工具視為可能拼出 | 保留 | 高。預備接線圖 |
| life/help/help_cant_sleep.png | 768x432 | 0.84／1.27 | 沒有任何載入 life/help 的程式；但 id 對得上 data/hero-requests.json（如 :284、:457），工具視為可能拼出 | 保留 | 高。預備接線圖 |
| life/help/help_chess_loser.png | 768x432 | 0.89／1.27 | 沒有任何載入 life/help 的程式；但 id 對得上 data/hero-requests.json（如 :284、:457），工具視為可能拼出 | 保留 | 高。預備接線圖 |
| life/help/help_empty_purse.png | 768x432 | 0.87／1.27 | 沒有任何載入 life/help 的程式；但 id 對得上 data/hero-requests.json（如 :284、:457），工具視為可能拼出 | 保留 | 高。預備接線圖 |
| life/help/help_fishing_bet.png | 768x432 | 0.91／1.27 | 沒有任何載入 life/help 的程式；但 id 對得上 data/hero-requests.json（如 :284、:457），工具視為可能拼出 | 保留 | 高。預備接線圖 |
| life/help/help_sore_throat.png | 768x432 | 0.90／1.27 | 沒有任何載入 life/help 的程式；但 id 對得上 data/hero-requests.json（如 :284、:457），工具視為可能拼出 | 保留 | 高。預備接線圖 |
| life/wish/best_work.png | 512x512 | 0.29／1.00 | 沒有 life/wish 載入碼；id 在 data/master/hero-wishes.json（:21、:35） | 保留 | 高。同上 |
| life/wish/top_spot.png | 512x512 | 0.30／1.00 | 沒有 life/wish 載入碼；id 在 data/master/hero-wishes.json（:21、:35） | 保留 | 高。同上 |
| life/wish/unbeaten.png | 512x512 | 0.46／1.00 | 沒有 life/wish 載入碼；id 在 data/master/hero-wishes.json（:21、:35） | 保留 | 高。同上 |
| life/mkt/mkt_L4_autumn.png | 2048x768 | 0.33／6.00 | 查無程式引用；docs/遊戲規格文件/系統規格書/Q版社會總規格書.md:417-418 有規劃 | 保留（或 PM 決定） | 中 |
| life/mkt/mkt_L4_winter.png | 2048x768 | 0.79／6.00 | 查無程式引用；docs/遊戲規格文件/系統規格書/Q版社會總規格書.md:417-418 有規劃 | 保留（或 PM 決定） | 中 |
| sprites/ui_families/general_detail/detail_header_bg.png | 442x196 | 0.026／0.33 | 只有 tools_node/validate-representative-spriteframe-assets.js:23 | 不急 | 中。效益極小，可能牽動工具 |
| sprites/lobby/icon_avatar_default.png | 128x128 | 0.002／0.06 | 只有 tools/gen-ui-sprites.ps1 | 不急 | 中。效益極小，可能牽動工具 |
| sprites/ui_families/common/progress_bar/track.png | 128x24 | 0.001／0.01 | 查無完整路徑（同夾 fill 有用） | 不急 | 中。效益極小，可能牽動工具 |

另：data/hall-map/han13-mask.png 有用（WorldMapPanel）；avatars、bust、chibi、qhead、items、skill-art、popups、life/scenes、*_battle、*_portrait 等都能由 id 樣板拼出，一律算有用。life/mkt/mkt_hotspots、mkt_walkmask 是規格書列的製圖用圖（很小），未列入刪除。

## 表三：過大的圖（15 張）
顯示尺寸沿用 D 報告（靜態推算、未實機）。我另外確認：檔案都在、尺寸相符；_battle 的使用端是 ui/core/BattleArtController.ts:41（戰法閃現，TacticFlashOverlay.ts 寬固定 300）與 GeneralPortraitStandee.ts:15（站牌備援）；femaleStandInCandidates（GeneralArtPaths.ts:190）也可能借用作小人偶。

| 路徑 | 原尺寸 | 檔案／解開 MiB | 引用證據 | 建議尺寸（省 MiB） | 風險 |
|---|---|---|---|---|---|
| sprites/generals/cao_cao_battle.png | 1086x1448 | 2.28／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x683（4.66） | 低。需編輯器重匯 |
| sprites/generals/bao_san_niang_battle.png | 1024x1536 | 2.11／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/cheng_yu_battle.png | 1024x1536 | 2.38／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/hua_man_battle.png | 1024x1536 | 1.55／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/sun_shang_xiang_battle.png | 1024x1536 | 2.20／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/wang_yi_battle.png | 1024x1536 | 2.29／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/xiahou_shi_battle.png | 1024x1536 | 2.35／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/xiao_qiao_battle.png | 1024x1536 | 1.75／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/zhang_chun_hua_battle.png | 1024x1536 | 1.95／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/zhang_he_battle.png | 1024x1536 | 1.47／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/zhang_xing_cai_battle.png | 1024x1536 | 1.48／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/generals/zhao_e_battle.png | 1024x1536 | 1.98／6.00 | GeneralArtPaths.ts:39 樣板 {file}_battle；顯示約 367x550px | 512x768（4.50） | 低。需編輯器重匯 |
| sprites/ui_families/general_detail/v3_final/crest_face_final.png | 1024x1024 | 1.43／4.00 | general-detail-unified-default.json:353,510；data/bloodline-visual-table.json:5；顯示約 147px | 256x256（3.75） | 低到中。生成工具 gen-ui-v9 可能覆寫回大圖 |
| sprites/items/item_weapon_material.png | 512x512 | 0.18／1.00 | ui/core/ItemIconArt.ts:14；顯示約 242px | 256x256（0.75） | 低。只有 1.06 倍餘裕 |
| sprites/ui_families/general_detail/icons/v3_parts/badge_rarity_legendary_flat.png | 231x395 | 0.17／0.35 | GeneralDetailChromePresenter.ts:70-71；顯示約 117x183px | 140x240（0.22） | 中。省很少，非等比要另核裁切 |

合計省約 58.9 MiB（解開）。
- DeployPanel 五張兵種圖（各約 4 MiB 解開）也過大，**已處理**，不佔這 15 名。
- 沒列的大圖：textures/bg_water.png（2752x1536，16.1 MiB；data/scene-backgrounds.json:16、BoardRenderer.ts:277）是全螢幕戰場底，只比 1920x1080 設計大約 1.4 倍，不到「超過兩倍」，D 報告也沒列；可另外評估。街景、大廳背景、全身立繪屬大畫面顯示，不列。

## 低風險可直接做
1. 刪三張店家舊背景（png＋png.meta，省檔案 7.47 MiB；執行時本來就沒載入）：
   - life/mkt/bookshop/mkt_bookshop_background、life/mkt/clinic/mkt_clinic_background、life/mkt/tavern/mkt_tavern_background
   - 要改的引用檔：無。資料夾清空後，連同 bookshop.meta、clinic.meta、tavern.meta 與空夾一起刪。
2. 合併 lightUp02：留 bundles/vfx_core/prefabs/levelUp/lightUp02.png（31c7dae1-9297-4870-8e53-e1399a2ad338），刪 bossAnger/lightUp02.png＋meta（d42313a9-2dba-4f1e-bacd-4f7fbee8cd8e）。
   - 把 d42313a9…@6c48a 換成 31c7dae1…@6c48a：bossAnger/angerLight01.mtl:27、angerLight02.mtl:27、bossAnger.prefab:1439。
3. 縮 12 張 _battle（cao_cao 512x683，其餘 512x768）：原檔原名覆蓋，UUID 不變，引用檔不用改。要用 Cocos 編輯器重匯，讓 .meta 的尺寸與頂點更新，連 meta 一起提交。省解開約 54 MiB。
4. item_weapon_material 縮 256x256：同上做法，引用檔不用改。

需先點頭再做：play 19 張、sapphire 9 張（查無引用但剛交付）、crest_face_final、fightLight02。
做完要跑的（本次未跑）：測試、編輯器開一次看有沒有缺資源。
