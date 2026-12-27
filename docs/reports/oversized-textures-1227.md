# 過大貼圖清單（wt-t，cloud/stack-1228-a）

結果：符合判準的只有 15 張（不足 40 張，不硬湊）。未壓縮合計省 58.9 MiB；若全用 ASTC 6x6 約 6.5 MiB。
另有 resources/icons 5 張（20.1 MiB）疑似死圖，未計入上列合計，見下。

## 清單（依省量排序；路徑前綴 assets/，…/ = resources/sprites/）

| # | 檔案 | 原圖 | 最大顯示px | 建議 | 省MiB |
|---|---|---|---|---|---|
| 1 | …/generals/cao_cao_battle.png | 1086x1448 | 367x489 [A] | 512x683 | 4.66 |
| 2 | …/generals/bao_san_niang_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 3 | …/generals/cheng_yu_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 4 | …/generals/hua_man_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 5 | …/generals/sun_shang_xiang_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 6 | …/generals/wang_yi_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 7 | …/generals/xiahou_shi_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 8 | …/generals/xiao_qiao_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 9 | …/generals/zhang_chun_hua_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 10 | …/generals/zhang_he_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 11 | …/generals/zhang_xing_cai_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 12 | …/generals/zhao_e_battle.png | 1024x1536 | 367x550 [A] | 512x768 | 4.50 |
| 13 | …/ui_families/general_detail/v3_final/crest_face_final.png | 1024x1024 | 147x147 [B] | 256x256 | 3.75 |
| 14 | …/items/item_weapon_material.png | 512x512 | 242x242 [C] | 256x256 | 0.75 |
| 15 | …/ui_families/general_detail/icons/v3_parts/badge_rarity_legendary_flat.png | 231x395 | 117x183 [D] | 140x240 | 0.22 |

來源代號（檔:行，前綴 assets/scripts/ 或 assets/resources/）
- A：ui/core/TacticFlashOverlay.ts:19,74-77，SSR/UR 戰法閃現，立繪寬固定 300 設計單位。另一載入點是戰場站牌（battle/views/GeneralPortraitStandee.ts:87，更小，且預設不啟用：UnitPresentationConfig.ts:385）。
- B：ui-spec/fragments/layouts/gdv3-bloodline-overview-modules.json:150-154（120x120；另一處 62x62）。
- C：scripts/ui/coreux/BagLayout.ts:65,69 與 UxDraw.ts:96（背包詳情圖示 150，再乘版面縮放）。
- D：ui-spec/layouts/general-detail-unified-main.json:54（96x150）。

九宮格：上列全部 .meta 邊框皆 0 或無 sprite-frame，不需保邊。合圖：A 雖 packable 但大於 512，不進動態合圖；B、C、D 為 texture 型；皆不在 .pac 圖集。
缺檔：上列實檔都在。全專案有 26 張只有 .meta（用 meta 的 rawWidth/rawHeight），其中 texture 型沒有尺寸者無法量。

## 判準與換算
- 過大：最大顯示實際像素的長邊 < 原圖長邊 / 2。
- design resolution：橫 1920x1080（settings/v2/packages/project.json、ui/core/OrientationCore.ts:8），直 1080x1920（:9）。
- fit：視窗比設計窄用 FIXED_WIDTH，否則 FIXED_HEIGHT（ui/core/AdaptiveResolution.ts:10-15）。戰場等場景鎖橫式設計（OrientationManager.ts 的 installNonLobbyLandscapeLock）。
- 取最大的 3 倍 iPhone（440x956 CSS，未扣安全區）：橫拿 440/1080、直拿 440/1080，皆 1 設計單位 = 1.222 px。直拿硬看戰場（橫式設計、直視窗）較小，不取。390x844 機型為 1.083。
- coreux 版面單位另乘 UxDraw.ts:96 的 scale 後才是設計單位。
- 建議尺寸：等比縮小，不小於顯示像素（原則留 1.2 倍以上，再靠到現有同類規格）。A 用現有 512x768 立繪規格（約 1.4 倍）；B 256（1.7 倍）；C 比照其他道具 256（僅 1.06 倍）；D 140x240（1.2 倍以上）。
- MiB = w*h*4/1024/1024（不含 mipmap）；ASTC 6x6 約為 1/9。

## 疑似死圖（先確認再刪，不必縮）
assets/resources/icons/{shield,pikeman,archer,infantry}.png（1456x720）與 cavalry.png（1407x768），合計 20.1 MiB。唯一引用是 DeployPanel.ts:467，但沒有場景或 prefab 掛 DeployPanel（BattleScene 用 DeployComposite）。放在 resources 會進包，但不載入就不佔執行時記憶體。

## 檢查過、不列的大宗
- 立繪 1024x1536（含大量 6 MiB 圖）：大廳主公、武將詳情（框 728x1004 設計 ≈ 890x1227 px）等大圖顯示，長邊超過 768，不符判準。仍可另案評估小幅縮到約 1280 高。
- 頭像 256、生活技能圖 512、chibi、bust、背景、道具 256：最大顯示都達原圖一半以上（技能圖主要是練習木牌約 373 px 與玩法底圖）。
- 邊界：ui/stat-icons 6 張 256，最大約 129 px，剛好過半；若判準放寬，縮到 128~160。

## 限制
- 靜態閱讀推算，沒有實機量測；顯示尺寸由人工追載入端，不是全自動逐張比對，可能漏掉某個更大或更小的用法。「未列」不等於逐張證明過。
- 頭像、道具、chibi、bust 等按資料夾取最大用法判斷，沒有逐一確認每張圖都會走到最大的那個畫面。
- 版面由資料比例決定、鏡頭可縮放（戰場雙指 1.6 倍、分區地圖）、粒子世界座標者，列為「無法判定」（見 TSV 狀態欄），不猜。
- A 組以 .ts 與 JSON 字面查到的載入端為準；若之後開啟站牌備援或新增大圖用 _battle，需重算。
- 全部 MiB 是該圖載入時的上限，不代表同時在記憶體。

完整 TSV：oversized-textures-1227.tsv（同資料夾；含過大、疑似死圖、邊界、無法判定）。腳本：dims.py、refs.py、gen.py。
