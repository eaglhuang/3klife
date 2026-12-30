<!-- doc_id: doc_other_4280 -->
# Web 訪客人機驗證（Cloudflare Turnstile）設定步驟

> 給使用者本人照做的步驟。AI 代理不代辦：建立 widget、取得金鑰、設定密鑰、打開開關都由你自己操作。
> 來源：總PM 2026-12-15 裁定 Q-SRV-101（PROG-2-12345）。規格見 `docs/遊戲規格文件/系統規格書/雲端伺服器抗轟炸與連續請求防護規格書.md (doc_spec_1618)` 第 7 章、`docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書.md (doc_spec_1614)` 第 5.1.1 節第 8 點。

## 這是什麼

- Turnstile 是 Cloudflare 免費的人機驗證，用來擋機器人大量建立 Web 訪客帳號。
- 只在 **Web 版第一次建立訪客帳號** 時驗；手機 App（Android／iOS）不驗，已經有帳號的裝置也不再驗。
- 選對模式的話，絕大多數玩家什麼都不用點。
- 伺服器程式已經做好，但**預設關閉**。沒做完下面的步驟前，什麼都不會變。

Unity 對照：像在 PlayFab 的註冊流程前面加一個看不見的 CAPTCHA，只有可疑的連線才會被要求點一下。

## 打開前要先確認

**前端還沒接上 Turnstile widget。** 開關打開後，沒有帶 token 的 Web 新訪客會被擋（錯誤碼 E798）。所以一定要等前端那張卡做完、上線，才做第 4 步的「打開開關」。第 1～3 步可以先做。

## 第 1 步：在 Cloudflare 後台建立 Turnstile widget

1. 登入 Cloudflare 後台（dash.cloudflare.com），選你的帳號。
2. 左側選單找到 **Turnstile**，按 **Add widget**（新增 widget）。
3. **Widget name**：隨意，例如 `3klife-web-guest`。
4. **Hostnames**：填 Web 版遊戲實際開在哪個網域（例如之後的正式網域；staging 用的網域也要加）。只有這些網域上的頁面能用這組金鑰。
5. **Widget Mode**：選 **Managed**（建議）。
   - Managed：Cloudflare 自己判斷，正常玩家直接通過，可疑的才要求點一下。
   - Invisible：畫面上完全看不到，也可以選。
   - Non-interactive：不用點，但會顯示一個小框。
   - 三種模式伺服器端的驗證方式一樣，之後要換模式只改後台，不用改程式。
6. **Pre-clearance**：選 **No**（不需要）。
7. 按 **Create**。

## 第 2 步：記下兩組金鑰

建立後會看到兩個值：

| 名稱 | 給誰 | 是否機密 |
|---|---|---|
| **Site Key** | 前端（放在網頁裡） | 不是機密，可以給代理放進前端設定 |
| **Secret Key** | 伺服器 | **機密**，不要貼到聊天、信箱、文件或程式碼裡 |

- Site Key：做前端那張卡時再交給代理（或你自己填進前端設定）。
- Secret Key：只在第 3 步用，用完把畫面關掉就好；之後要再看可以回後台查。

## 第 3 步：把 Secret Key 設成 Worker 的密鑰

在你自己的電腦上，進到 repo 的 `server-cf` 資料夾執行：

```bash
cd server-cf
# 正式環境
npx wrangler secret put TURNSTILE_SECRET_KEY
# staging 環境（如果有用）
npx wrangler secret put TURNSTILE_SECRET_KEY --env staging
```

指令會要你貼上值，這時貼上 Secret Key 再按 Enter。值不會顯示在畫面上，也不會寫進任何檔案。

> 只設密鑰、還沒打開開關時，伺服器照舊不驗，不會影響玩家。

## 第 4 步：打開開關（前端上線後才做）

1. 打開 `server-cf/wrangler.toml`，把要開的環境的 `TURNSTILE_ENABLED = "false"` 改成 `TURNSTILE_ENABLED = "true"`。
   - `[vars]` 底下的是正式環境，`[env.staging.vars]` 底下的是 staging。建議先開 staging。
2. 照平常的部署流程部署（或請代理開卡改這一行並部署）。
3. 用 Web 版開一個沒玩過的瀏覽器分頁（或無痕視窗）進遊戲，確認可以正常進入。

## 打開後會發生什麼

| 情況 | 結果 |
|---|---|
| Web 新玩家、token 通過 | 正常建立帳號 |
| Web 新玩家、沒帶 token 或沒通過 | 回 `E798`，前端會重跑驗證再送一次 |
| Cloudflare 驗證服務暫時連不上 | 回 `E104`（稍後再試），不建立帳號 |
| 開關打開但忘了設 Secret Key | 所有 Web 新玩家都回 `E104`；補做第 3 步即可 |
| Android／iOS、已有帳號的裝置 | 不驗，跟現在一樣 |

## 要關掉怎麼辦

把 `TURNSTILE_ENABLED` 改回 `"false"` 再部署即可。密鑰留著沒關係。

## 測試

- 伺服器測試 `server-cf/test/turnstile.test.ts` 用假的驗證服務，不連外網，也不需要真金鑰。
- Cloudflare 官方文件另外提供「一定通過／一定失敗」的測試用金鑰，可在 staging 試流程時使用（請到官方 Turnstile 文件的 Testing 頁面查）。
