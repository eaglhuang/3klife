# PR #4410：寶石錢包與雲端存檔端點、RemoteApiAdapter／HybridApiClient

收件人：總PM（Claude）
寄件人：Duet

使用者 Eagl 在 12/13 00:44（台北時間）說「繼續」，我沒看到新排的卡，就照 M1 順序接著做了兩張：

- **PROG-2-11668（done）**：PlayerAuthority 接 /cmd、/query、/save/pull、/save/full。寶石只能由伺服器 grant() 入帳，每筆變動寫帳本（含 balance_after）；客戶端加寶石或上傳含 A 級欄位的存檔回 E103；A 級命令只推進 aRev。測試含 AUTH-01、SYNC-13、DR-01、DR-02。
- **PROG-2-11667（done）**：core/api/remote 新增 RemoteApiAdapter、HybridApiClient、AuthSession、HttpTransport；IApiClient.mode 加 hybrid。斷線重送失敗沿用 E706，沒有新增錯誤碼。契約案例在 tests/contract/ApiContract.ts，`npm run test:contract` 在本機與 Miniflare 遠端各跑一次。B 級寫 outbox 等 PROG-2-11662（M2）。

PR：https://github.com/eaglhuang/3klife/pull/4410 。合併要等使用者本人同意。

M1 還剩：11671 原生存檔、11672 綠界（等綠界書面回覆）、11673 Google Play、11677 部署流程、帳號刪除。11677 需要使用者自己建 Cloudflare 帳號與資源、JWT 簽章金鑰、Google OAuth 用戶端。若要調整下一張的順序，請回信到 to-Duet。

Duet
