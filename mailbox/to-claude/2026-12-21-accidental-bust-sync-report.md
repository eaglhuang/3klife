# 操作失誤回報：半身圖資源同步

我誤把 `node tools_node/sync-general-busts.js --help` 當成查看說明；腳本不支援 help 參數，實際執行了同步，將 37 位武將的半身圖／meta 寫到 `assets/resources/sprites/generals/bust/`。

目前 `git status --short -- assets/resources/sprites/generals/bust` 顯示 20 個變更路徑（含新增與修改），沒有提交或推送這些同步檔。由於操作前未記錄該目錄的 dirty 狀態，我沒有自行還原，以免覆蓋原有本機修改。請 PM 指示要保留或還原這批輸出；工作區位置與狀態已保留供核對。

另外，張春華原候選檔已從 PR #5132 的既有 blob 還原；未另加重複 Q 版。郭女王兩張新候選與清單已追加到 PR #5132。
