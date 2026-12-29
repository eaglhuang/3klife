# 第 3 季（秋）存檔：還原與續玩（給 A3）

- 版本：v65 本機建置（zh-TW，1280x720），程式基準 eea8d83ea。
- 存檔是 IndexedDB 物件，不是 localStorage 字串。資料庫 `3KLifeData`（版本 1），store `kv`，key `player.save`，值為**物件**（不是 JSON 字串）。
- 本目錄的 `s3-save.json` 就是 `player.save` 的值（已 JSON 化，97,556 bytes）。季節欄位 `gameTime.currentSeason = 3`，`currentYear = 1`。

## 一、怎麼還原（未實測，請先在你的環境試）

1. 固定來源：IndexedDB 綁 origin（含埠）。請用 `http://127.0.0.1:8782/index.html?lang=zh-TW`（或任何固定埠，但每次都要同埠）。
2. 開頁面後，用 `page.evaluate` 寫入：
   ```js
   const s = await (await fetch('s3-save.json')).json();  // 或由你的程式直接帶入
   await new Promise((res, rej) => {
     const r = indexedDB.open('3KLifeData', 1);
     r.onupgradeneeded = () => r.result.createObjectStore('kv');   // 若 store 已存在不會進來
     r.onsuccess = () => {
       const tx = r.result.transaction('kv', 'readwrite');
       tx.objectStore('kv').put(s, 'player.save');
       tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error);
     };
   });
   ```
   注意：`kv` 的 keyPath／是否 out-of-line key，以匯出時的結構為準（匯出為 keys／values 平行陣列，key 為字串 `player.save`）。寫入前請先讀出一筆確認格式一致。
3. 重新載入頁面，應進入大廳，頂部「第 1 年 3 季・晝」，畫面為秋景。

## 二、已知限制

- 本還原法**沒有實測**（寫回 IndexedDB 後是否直接進大廳未驗證）。最穩的做法仍是照 `s3-save.js` 從標題重走（春夏彈窗都寫死在腳本裡）。
- 同時存在 `player.save.bak`（約 75.8 KB）與 `player.save.rev`（整數）。本檔只還原 `player.save`，未寫 `.bak`、`.rev`。若遊戲讀取時比對 rev，可能需要一併寫入，未確認。
- 不含 localStorage（裝置 ID、locale、偏好等），也不含 `generals_active`、`cold_archive_season_1_Q*` 等其他 store。

## 三、身分頁點法（開場）

標題 → 開始遊戲 → 略過 → 推開大門 → 豫州 → 就在豫州落腳 → **就說是士族子弟** → 開始第一年 → 知道了。
（「就說是士族子弟」是身分選擇；A3 卡住的應是這一頁。若還原存檔，開場鏈可跳過，直接從大廳開始。）

## 四、隱私

- 已掃描 `s3-save.json`：沒有 email、帳號、deviceId、userId、accountId、password、Bearer。
- 含字樣 `ITEM_ADMISSION_TOKEN`（遊戲道具 ID），與 `loginStreak`／`lastLoginDay`（遊戲內登入連續天數）。皆為遊戲用語，非帳號。
