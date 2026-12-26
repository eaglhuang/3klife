# 1227-c 第二版：刪掉舊開場信宿主；開場按鈕不被存檔卡死（wt-letter2 commit 0bcb90435e，未 push）
## 刪除清單（刪前 git grep 確認只服務舊信件宿主）
- LobbyOpeningPanels：_openingLetterHost、mountHost('OpeningLetterHost')、版型文字/藏子節點邏輯
- LobbyScene：opening-letter-screen 的轉向重建分支、port 的藏子節點與 host 參數
- ui-spec：screens/opening-letter-screen、skins/opening-letter-screen.skin、layouts/opening-letter-main(.portrait)（含 .meta）
- ui/components/UIOpeningLetterPanel.ts(.meta)（場景/預製件/程式皆無引用）
- 登記：screen-orientation-tiers 的 OpeningLetterHost、.ui-spec-snapshot 3 筆、ui-selfdraw-baseline 1 筆、docs/cross-ref/code/ui-spec-json.md 1 列
- 改名不刪：teahouse-opening.json hook → OpeningLetter.showInRoom；LifeDevOpen 安靜名單 → openingLetter（配整頁節點）
- 保留：BtnCloseOpeningLetter 節點名（playtest 腳本在用）、主翻譯檔、存檔欄位；舊宿主測試斷言改用信頁替身
## 共用重排（_keepOpeningOnTop，由下到上）逐一確認
- 開場白、名將登場、少年挑選：看完/選完即 active=false，有內容才亮
- 宿命池：確定後 closeDestinyPool 且不再列入；卡在存檔時最多 1.5 秒
- 引導卡：整頁暗底＋卡（會擋點擊）。原本會蓋住舊玩家未讀信（每 0.3 秒重整也會抬上來）→ 信讀完才出，且排序信在最上
- 信頁：只有彈窗本身，沒有空宿主
## 存檔等待
- 選出身／宿命確定：最多等 1.5 秒；逾時往下，背景 3/10/30 秒重試（每次重取當下進度，寫入端依序），用完提示
- 宿命確定期限內失敗：照舊留在原畫面提示、再按確定重試。選出身失敗：往下＋背景重試
- 同一路徑另修：開局中 setLeadGeneral 的自動存檔改不等；開局禮物最多等 1.5 秒；抽宿命池最多等 3 秒改本機抽（API 命令排隊，卡住的存檔會堵住它們）
- 行為改變：原本開局中自動存檔失敗顯示「開局失敗」重開局；現在新局已開，顯示「存檔失敗，按確定重試」
- 新字 1 個：ui.save.retry_failed（i18n-requests/save-retry-1227c.json，程式有繁中後備）
## 驗證
- tsc 0 錯；相關套件 427 項全過（之後只補 1 個斷言，重跑 3 套件 42 項全過）
- 突變 9 種（接線掛錯、再疊空宿主、重排拿掉信頁、拿掉引導等信、各處改回直接等、不重試）皆轉紅
- 對 origin/cloud/stack-1228-a：git apply --3way --check 通過（臨時 worktree 已移除）
## 沒驗到
- 沒跑實機/Cocos（轉向、層序是替身模擬）；全套沒跑；UiPopup 排隊中的情形沒測
- 名單內彈窗（日報、季報等）若同時開著仍會被抬到信上（看得見、可關，原本就如此，未改）
- 存檔永久卡死時，開場後其他走 API 的操作仍會排隊等（本次只保開場按鈕）；1.5/3 秒未在慢機量過
