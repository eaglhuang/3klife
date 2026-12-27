# 未開壓縮、或透明通道用不到的圖（只列表，設定不改）

底 cloud/stack-1230-a。看的是各圖 `.meta` 的 `useCompressTexture`；**沒有查建置輸出實際是什麼格式**。`bundles/vfx_core/textures/auto-atlas.pac` 有開壓縮，圖集內的圖可能因此已壓縮。開著的圖 meta 沒寫 presetId，是否為 ASTC 要本機確認。

- 圖 1404 張；開壓縮 204 張；沒開 1200 張（全部解開合計 1498.5 MiB，不會同時載入）。
- 有 alpha 但最低值 ≥250 的 PNG：30 張，75.4 MiB。改成不透明格式前要看用途（cfxr 特效多半是黑底疊加用，本來就不靠 alpha）。
- 完整清單：`image-compress-alpha-v66.tsv`。

## 沒開壓縮，最大 20 張
| 路徑 | 尺寸 | MiB |
|---|---|---|
| resources/textures/bg_water.png | 2752×1536 | 16.1 |
| resources/sprites/ui_bg/lobby_hall_autumn_bg.jpg | 1920×1480 | 10.8 |
| resources/sprites/ui_bg/lobby_hall_spring_bg.jpg | 1920×1480 | 10.8 |
| resources/sprites/ui_bg/lobby_hall_summer_bg.jpg | 1920×1480 | 10.8 |
| resources/sprites/ui_bg/lobby_hall_winter_bg.jpg | 1920×1480 | 10.8 |
| resources/sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg | 1935×1080 | 8.0 |
| resources/sprites/ui_families/general_detail/generated/general_detail_bg_v5_civil.jpg | 1935×1080 | 8.0 |
| resources/life/scenes/wedding_hall_landscape.jpg | 1920×1080 | 7.9 |
| resources/life/scenes/wedding_hall_portrait.jpg | 1080×1920 | 7.9 |
| resources/sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg | 1080×1920 | 7.9 |
| resources/sprites/ui_bg/lobby_hall_spring_bg_portrait.jpg | 1080×1920 | 7.9 |
| resources/sprites/ui_bg/lobby_hall_summer_bg_portrait.jpg | 1080×1920 | 7.9 |
| resources/sprites/ui_bg/lobby_hall_winter_bg_portrait.jpg | 1080×1920 | 7.9 |
| resources/sprites/ui_families/gacha/generated/gacha_preview_bg_full.jpg | 1920×1080 | 7.9 |
| resources/sprites/generals/wang_shuang_portrait.png | 1199×1312 | 6.0 |
| resources/sprites/generals/diao_chan_portrait.png | 971×1620 | 6.0 |
| resources/sprites/generals/bao_san_niang_portrait.png | 1024×1536 | 6.0 |
| resources/sprites/generals/bu_lian_shi_portrait.png | 1024×1536 | 6.0 |
| resources/sprites/generals/bu_zhi_portrait.png | 1024×1536 | 6.0 |
| resources/sprites/generals/cai_shi_portrait.png | 1024×1536 | 6.0 |

## 透明通道用不到
| 路徑 | 尺寸 | MiB | alpha | 壓縮 |
|---|---|---|---|---|
| resources/life/mkt/mkt_L1_left_seamfix.png | 2048×1536 | 12.0 | 全不透明 | 開 |
| resources/life/mkt/mkt_L1_right_seamfix.png | 2048×1536 | 12.0 | 全不透明 | 開 |
| resources/icons/shield.png | 1407×768 | 4.1 | 全不透明 | 關 |
| resources/textures/bg_normal_day.png | 1376×768 | 4.0 | 全不透明 | 關 |
| resources/textures/bg_normal_night.png | 1376×768 | 4.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_bubble.png | 1024×1024 | 4.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_bubble_2.png | 1024×1024 | 4.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_magic_star.png | 1024×1024 | 4.0 | 全不透明 | 關 |
| resources/icons/archer.png | 1456×720 | 4.0 | 全不透明 | 關 |
| resources/icons/cavalry.png | 1456×720 | 4.0 | 全不透明 | 關 |
| resources/icons/infantry.png | 1456×720 | 4.0 | 全不透明 | 關 |
| resources/icons/pikeman.png | 1456×720 | 4.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_electric_small_anim_4x2.png | 1024×512 | 2.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_aura_rays.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_aura_runic.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_cloud_blur.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_fire_small_anim.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_heart.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_skull.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_star.png | 512×512 | 1.0 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_stretch_spike_fade.png | 512×256 | 0.5 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_line_loop_electric.png | 512×128 | 0.2 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_ring_electric.png | 512×128 | 0.2 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_ring_ice.png | 512×128 | 0.2 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_stretch_trait.png | 512×128 | 0.2 | 全不透明 | 關 |
| bundles/vfx_core/textures/trails/tex_trail_split.png | 256×256 | 0.2 | 全不透明 | 關 |
| resources/ui/tiger-tally/card-art/troops.png | 287×142 | 0.2 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_hit_triangle.png | 128×256 | 0.1 | 全不透明 | 關 |
| bundles/vfx_core/textures/cfxr/cfxr_hit_triangle_2.png | 128×256 | 0.1 | 全不透明 | 關 |
| bundles/vfx_core/textures/trails/mep_trail_soft.png | 256×64 | 0.1 | 全不透明 | 關 |
