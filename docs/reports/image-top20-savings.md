# 最大 20 張未開壓縮圖：估計可省記憶體

現在以 RGBA8（寬×高×4）計。ASTC 4×4 每像素 1 byte（省 75%）、6×6 約 0.89 byte（省約 89%）。只是公式估算，沒有編譯、沒量實機；不支援 ASTC 的裝置會退回原格式。這些圖不會同時在記憶體裡。透明用不到的圖只改成 RGB，多數 GPU 仍按 4 byte 存，不能指望省。

| 圖 | 尺寸 | 現在 MiB | 4×4 省 | 6×6 省 |
|---|---|---|---|---|
| resources/textures/bg_water.png | 2752×1536 | 16.1 | 12.1 | 14.3 |
| resources/sprites/ui_bg/lobby_hall_autumn_bg.jpg | 1920×1480 | 10.8 | 8.1 | 9.6 |
| resources/sprites/ui_bg/lobby_hall_spring_bg.jpg | 1920×1480 | 10.8 | 8.1 | 9.6 |
| resources/sprites/ui_bg/lobby_hall_summer_bg.jpg | 1920×1480 | 10.8 | 8.1 | 9.6 |
| resources/sprites/ui_bg/lobby_hall_winter_bg.jpg | 1920×1480 | 10.8 | 8.1 | 9.6 |
| resources/sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg | 1935×1080 | 8.0 | 6.0 | 7.1 |
| resources/sprites/ui_families/general_detail/generated/general_detail_bg_v5_civil.jpg | 1935×1080 | 8.0 | 6.0 | 7.1 |
| resources/life/scenes/wedding_hall_landscape.jpg | 1920×1080 | 7.9 | 5.9 | 7.0 |
| resources/life/scenes/wedding_hall_portrait.jpg | 1080×1920 | 7.9 | 5.9 | 7.0 |
| resources/sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg | 1080×1920 | 7.9 | 5.9 | 7.0 |
| resources/sprites/ui_bg/lobby_hall_spring_bg_portrait.jpg | 1080×1920 | 7.9 | 5.9 | 7.0 |
| resources/sprites/ui_bg/lobby_hall_summer_bg_portrait.jpg | 1080×1920 | 7.9 | 5.9 | 7.0 |
| resources/sprites/ui_bg/lobby_hall_winter_bg_portrait.jpg | 1080×1920 | 7.9 | 5.9 | 7.0 |
| resources/sprites/ui_families/gacha/generated/gacha_preview_bg_full.jpg | 1920×1080 | 7.9 | 5.9 | 7.0 |
| resources/sprites/generals/bao_san_niang_portrait.png | 1024×1536 | 6.0 | 4.5 | 5.3 |
| resources/sprites/generals/bu_lian_shi_portrait.png | 1024×1536 | 6.0 | 4.5 | 5.3 |
| resources/sprites/generals/bu_zhi_portrait.png | 1024×1536 | 6.0 | 4.5 | 5.3 |
| resources/sprites/generals/cai_shi_portrait.png | 1024×1536 | 6.0 | 4.5 | 5.3 |
| resources/sprites/generals/cai_yan_portrait.png | 1024×1536 | 6.0 | 4.5 | 5.3 |
| resources/sprites/generals/cao_ang_portrait.png | 1024×1536 | 6.0 | 4.5 | 5.3 |

合計 167 MiB；4×4 省約 125，6×6 省約 148。
