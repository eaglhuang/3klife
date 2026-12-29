# 第1年秋大廳「前往」「推進一季」沒反應 查證

結論：未能判定。兩鈕都沒有可見反應。非本機檔案缺失（找不到檔案的請求只有 8787 同步服務）。點擊路徑有 cc.Button 與 Year1GoalsPanel 全螢幕層，需要玩家端或原始碼追蹤才能定案。

## 1. 重載前（同一存檔、session 1）
- 畫面：第1年3季 第4/9步「打完黃巾，看看阿米的名帖」。
- 前往 (572,129) 點 2 次、推進一季 (1168,676) 點 2 次，間隔 5 秒。
- 無閃爍、無提示、無面板變化。
- 圖：img/L-stuck-1.svg（起始）、img/L-stuck-2.svg（前往後）、img/L-stuck-3.svg（推進後）。
- 原始截圖在 shots/0781-L-stuck-0.png 等。

## 2. 重載（驅動重啟，同 profile，13:33:02）
- 標題畫面 → 點開始遊戲 → 載入大廳約 8% 到完成，約 60 秒內完成。
- 重載後立刻（約 17 秒）：圖 shots/0798-L-reload-lobby.png（載入中）。
- 重載後 60 秒（約 83 秒）：圖 img/L-stuck-4.svg。畫面出現彈窗「城郊守住了」（名聲+20、銀兩+25，收下）。這次重載前沒有此彈窗。
- 重載後 89 秒與 95 秒：前往、推進各點 1 次，圖 img/L-stuck-5.svg、img/L-stuck-6.svg。彈窗擋住，無反應。
- 點「收下」(640,434)，約 107 秒後，前往 (108 秒) 與推進 (114 秒)，各點 1 次。圖 img/L-stuck-7.svg、img/L-stuck-8.svg。畫面無變化。
- 第二次重載（13:36:30）：無彈窗，錢糧數字與第一次不同（銀 1080→1105）。只做了節點探測，沒有再點兩鈕，故未重做 90 秒點擊。圖 img/L-stuck-9.svg。

## 3. 失敗網址
- http://127.0.0.1:8787/api/v1/auth/guest：net::ERR_CONNECTION_REFUSED（大廳載入時，約 17 秒與 54 秒）。
- 之前的 log 有 501 POST 與 ERR_CONNECTION_REFUSED（沒記網址，多為同一 8787 同步服務）。
- 無 pageerror。無 4xx/5xx 之外的資源缺失。

## 4. 點擊當下 console
- 點前往後約 4 秒，log 出現 `缺少翻譯 ui.lobby.hint.window_open`（改顯示 zhTW 原文）。這代表前往的處理程式可能有跑到提示，但畫面看不到結果。時間差有 log 延遲，不能確定是點擊造成。
- 點推進一季時無 console 訊息。

## 5. 節點觀察（唯讀；快照在 snap/）
- 兩點都在 canvas 上（DOM 上最上層是 GameCanvas）。
- 前往 (設計座標 858,887) 最上層節點是 `Year1GoalsHost/Year1GoalsRoot/Year1GoalsCard/BtnY1Next`（cc.Button，有 Year1GoalsPanel 元件的上層）。它是可點的按鈕，但點了沒反應。
- 推進一季 (設計座標 1752,66) 最上層是全螢幕 `Year1GoalsHost/Year1GoalsRoot`（1920x1080，無 BlockInputEvents）。下面的 `LobbyHallScreen_span_5`（推進一季文字）被蓋住，這是可疑點。
- `UiPopup:ami_bag`：啟用中，全螢幕（1920x1080），含 cc.BlockInputEvents。但繪製順序在大廳之前，不是最上層。這次重載的 probe 沒有觸及它。
- `__ui-backdrop`：啟用中，全螢幕，在大廳之前。
- 阿米名帖 popup 有 ami.letter、ami.all、ami.next、popup.back、Close 按鈕，都啟用中。畫面上沒有顯示，可能是殘留的開啟狀態。

## 6. 原始碼對照（唯讀，674c624c53）
- 換季閘門：`assets/scripts/core/managers/GameSession.ts:11552` 的 advanceSeason 會丟 SeasonGateError；閘門來自 `GameSession.ts:13545` 的 seasonGateStageId（第一年秋黃巾沒贏就擋）。
- 閘門 UI：`assets/scripts/ui/scenes/LobbyScene.ts:10312` 的 _askSeasonGate，應該跳出「黃巾還在城郊」確認框。本次測試中推進一季沒有跳框，這點不合預期。
- 前往按鈕：year1-goals-main.json:148（BtnY1Next）。`LobbyMaterialSkin.ts:103` 會保留 BtnY1Next。沒找到 BtnY1Next 點擊處理函式的 TS（可能用事件名 binding）。

## 7. 存檔快照
- stuck-save.json（IDB 3KLifeData/kv，player.save savedAt 13:24:52，第1年3季）。
- 節點／座標：snap/scene-before.json、snap/hit-before.json、snap/tree-before.txt、snap/tree-after-ok.txt、snap/probe-r2.json、snap/probe-r3.json。

## 8. 判斷
- 第一下沒反應：是（重載前兩次都沒有）。
- 要等：未能判定。重載後 90 秒內點擊仍無反應；載入到 60 秒前後畫面已穩定。
- 永遠點不動：未能判定。前往點到的是 cc.Button，推進一季被全螢幕 Year1GoalsRoot 蓋住。需要查 Year1GoalsPanel.ts 的觸控處理與 BtnY1Next 的點擊綁定才能判定。
- 未做：沒有點「關掉每日彈窗、信箱、子選單」後再點的對照；ami_bag 沒有單獨關閉測試。
- 驅動仍在執行（tools/driver.js，新版含 requestfailed、console、hit、tree、probe 操作）。

## 主對話補記
- 重載後快照（snap/tree-after-ok.txt）：`UiPopup:ami_bag` 啟用中，但排在 `LobbyHallScreen` 前面＝畫在大廳後面，玩家看不到。點「前往」時出現提示鍵 `ui.lobby.hint.window_open`（大廳認為有視窗開著）。推測：看不見的彈窗佔著視窗位，「前往」「推進一季」都被擋。未證實。
- 重載前的節點快照 tree-before.txt 拍到的是登入畫面，不能當「卡住當下」的節點依據。
- 存檔快照：stuck-save.json（全新測試檔，無帳號資料）。
