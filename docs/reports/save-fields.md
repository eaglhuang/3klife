> 註：save-fields-r18.patch 反證未過（見 save-fields-review.md），請勿併入；修正版待推。

# 存檔三欄位＋手機為主判斷 20261228
底版 origin/cloud/v66-r18（1330590caa）；fields.patch 11 檔，不依賴 save-guard（該補丁 r16 起 ServiceLoader 套不上，未搬）。未推送、未部署。
衝突：r13→r16 一處（SyncServerRoots 測試名單，併兩邊）；r16→r18 無。r17 指定的 3754cee809 遠端找不到。
欄位（不升版、選填、不受預覽開關限制）：progressSeq{n,at}、pristine、heirCards{mentor,spirit}。本機卡不刪，欄位是副本。
實測互讀（基底 r18）：舊版讀→存，三欄原樣、無欄位遺失；新版再讀正常。大小：seq＋pristine 70 B；樣本教官卡約 4.2 KB／張、英靈卡 0.7 KB／張（主檔與備份各一份）。
全套：tsc 0；24964 過、5 略過、0 失敗（含四守門）。
改了 3 支既有測試：往返比對忽略流水號與 pristine；開場信測試等背景存檔（每次存檔多幾次讀取）；白名單測試排除三欄。
伺服器未改，三欄目前不送 v64（卡還沒進雲端）。要同步須加：sync06-patch-whitelist 兩表、SyncServerRoots，並部署。規則指紋測試過（未變）。
遊戲編號：沿用 npcPlayerId（每局隨機、已在存檔），沒加第四欄。缺此欄的舊檔各裝置會補出不同號。
待裁 1：「重新開始換掉的舊編號」須另記（手機本機＋伺服器帳號紀錄，非存檔欄位）；否則別台無法分辨。
待裁 2：不同編號且未標換掉時，本版按年季比大小。待裁 3：pristine＝0 季、無過關、無抽卡保底、無月卡、無卡。
畫面（歸 UIUX，未改）：新檔 ui/components/SaveResumedNotice.ts；呼叫點 core/managers/ServiceLoader.ts:470 旁，判斷接 CloudSaveSync.ts:85。
沒測到：判斷未接線；真機、伺服器、長期檔大小、匯入後卡片只增不減的玩家觀感。
風險：空間不足時會先清 .loadfail 舊副本，仍不夠才拿掉卡片副本。
