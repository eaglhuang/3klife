# 天下大亂開關、斬首掉落、裝備（基底 cloud/v66-r34）
- A `chaos-switch-r34.patch`：預設關。開法 `setEraChaos(true)`（EraShiftByCities.ts）或 rival-growth.provisional.json `eraShift.chaos.enabled=true`；0.6 與第 4 季同區可改。
- A 注意：只算諸侯不算玩家；沒城表的舊判定不變；rivalGrowth weak 的 capRatio 0.55 低於 0.6。未跑模擬。
- B `slain-gear-r34.patch`：原本斬首會走死亡歸檔出英靈卡（虎符不出）；現不歸檔。裝備須另開 gearBind，現行 5%、只出 SR。打敗即給的天生虎符（抓不到俘虜的戰鬥）不在斬首範圍，未動。
- C 已有：死後回倉庫、退役回倉庫或傳子嗣、N 不退、R 退竹簡。本次：銀兩改 0（SR 視為稀有級、SSR 為最高級）。
- 請裁：裝備只靠掉落免費取得（成本 0），故最高級不退錢；若仍要退少量錢，請給成本基準。SSR 目前也沒有取得來源。
- 未做「一件只能傳一次」：解讀為同一件只能傳子嗣一次、再退役回倉庫。需新存檔欄位：物件庫列 `Attributes.Heir_Passed: boolean`，未加。（若原意是每人只能傳一次，現狀已符合：一人只退役一次。）
- 驗證：tsc 0 錯；bypass 兩項通過；相關 suite 合跑 592 過 2 敗：I18nPermission 未套 B、C 也敗，MountedListWiring 單跑全過。兩補丁可叠加套用。
