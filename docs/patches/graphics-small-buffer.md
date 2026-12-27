# Graphics 緩衝區先開小、不夠再放大

三個版本，主檔與測試相同，只有 ServiceLoader.ts 的上下文不同：
- graphics-small-buffer-battlemem.patch：底 origin/fix/battle-mem-1227 @ 49fe45a2e3
- graphics-small-buffer-1228a.patch：底 08e92593eb（雲端找不到 1228a-lobby-v3 完整補丁，未對它驗過）
- graphics-small-buffer-1228b.patch：底 cloud/stack-1228-b

新檔（沒附 .meta，本機補）：assets/scripts/core/utils/GraphicsSmallBuffer.ts；測試 tests/GraphicsSmallBuffer.test.ts。
安裝點：ServiceLoader.initialize 開頭。裝之前已建立的 subModel 維持原大小。
關閉：網址帶 ?gfxSmallBuffer=0，或 GRAPHICS_SMALL_BUFFER_ENABLED=false。引擎版本不是 3.8.8、原生、缺方法：不裝。

全套：battlemem 22627 過／1 紅（api-bypass 棘輪，點名 SceneBackground.ts、PremiumSortieSkin.ts，本補丁沒改這兩檔）；
1228b 23365 過／1 紅（tally_frame_white 缺檔）。1228a 只跑了本 Suite。
限制：雲端沒有引擎建置，測試用照 3.8.8 流程寫的替身，沒有實畫面驗證。
