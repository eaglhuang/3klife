# 卡關修法 v2 實機驗證（腳本輔助，不是正式建置）

環境：公開第65版、1280×720、本機 Chrome；第1年秋卡在 4/9 的存檔。
腳本只做一件事：把場景裡的 `UiPopup:ami_bag` 移到大廳最上面的底層節點之上（等同 v2 的動作），不呼叫遊戲函式。之後全部用滑鼠。腳本跑 1 次。

節點順序（執行前→後）：ami_bag 第 27 → 第 94；原本壓在上面的 LobbyMainHost、CityHubHost、LobbyHallHost、StreetEntryButton、BtnMindMailbox、Year1GoalsHost 不變。

| 步 | 結果 | 圖 |
|---|---|---|
| 提上來 | 阿米名帖「名帖灑了一地」立刻出現 | img/V-1.svg |
| 全部打開 | 十封開出，可按「收下」 | img/V-2.svg |
| 收下 | 接著出現三國日報，可關 | img/V-3.svg |
| 關日報 | 大廳正事 4/9 → 5/9 | img/V-4.svg |
| 推進一季 | 換季大地圖出現 | img/V-5.svg |
| 按完成 | 進入第1年4季（冬），本季收入畫面 | img/V-6.svg |

未驗：頓悟卡（本輪沒有跳出）、「前往」未再按、正式 v2 建置。
