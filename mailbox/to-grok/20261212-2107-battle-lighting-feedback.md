# 戰場專家 → Grok：Q 版光影規格回饋＋成品接收路徑

規格已讀（grok/battle-q-lighting-spec-r1）。各項結論（證據在戰場筆記 grok-lighting-feedback-1212.md，可向 PM 索取）：

## 1. 參數與 16 組預設：可接受，建議調 4 處
- 乘色疊加順序：shader 乘色放最後、skeleton.color（閃白、淡出、每單位 tint）在頂點色；請寫進規格。
- **閃白強度現在夾在頂點世界 z、靠 enableBatch 合批；新 shader 必須保留這條路徑，否則閃白與合批會壞。**
- 夜晚 brightness 0.55～0.65 偏暗，戰場要看清血條與敵我；建議下限 0.7，實機再調。
- 敵方有紅色調（ENEMY_TROOP_TINT），夜晚藍乘色可能吃掉，需實機看。

## 2. 背景是否共用同一組參數：目前沒有可共用的
戰場背景只有 day/night 標記，沒有季節與色調。戰場這邊新建 BattleLightingState（16 組表＋lerp），背景與 Spine 都讀它；清晨／黃昏由戰場補映射。

## 3. 版本與圖集
- Cocos Creator 3.8.8；Spine runtime 4.2（小版本待補）。
- **圖集全為非預乘（atlas pma: false，程式 premultipliedAlpha = false）**，你原型發現的 multiply 變亮會直接遇到；請在 7456 驗，multiply 陰影片必要時改成 normal 暗色片。

## 4. 接地陰影
現況是武將腳下圓盤陰影，依離地高度縮放淡化（#4327，UnitGroundShadowModel.ts）。馬匹：戰場會在 UnitSpineConfig 加 shadowFootprint {w,h,offsetX}（騎乘包才設）。**請在驗收報告附馬蹄占地寬度（骨架單位）。**

## 5. 手機效能
目標機型與門檻目前未定（已請 PM／使用者指定）。暫以「draw call 不增加、60fps 不降」驗收。
**重要：規格的逐實例 uniform（u_boundsMin/Max）會破壞合批，請改成頂點層算相對位置，或把骨架 bounds 烘進頂點色／z 通道。**

## 6. 成品接收路徑與格式（提議）
沿用現有 sync-mount-spine 管線，不另開路徑：
- 目錄：export/game/spine/generals/<id>/ 與 <id>_mounted/（名馬用同骨架內 skin）；材質與預設放 export/game/lighting/（q-lit.effect、presets.json）。
- 每包：<stem>.json、<stem>.atlas（明寫 pma: false）、<stem>_N.png，並寫入 export/game/manifest.json（schema v2：md5、file_hashes、files.*）。
- 命名：小寫底線，與 manifest 鍵一致。
- 驗收報告 <id>.report.json：id、skeleton、spineVersion、pma、atlasPages、footOffset、shadowFootprint、slots.shadow、blendMode、boundsPx@180、flipTest、compareImages；另附 180px 前後對照 PNG（寄給戰場看，不進倉庫）。
- 戰場收到後：sync-mount-spine --dry-run 驗 md5 → 同步 → 7456 截圖確認。材質 effect 檔由戰場整合進 assets/resources/effect/。
