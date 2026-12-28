# 預覽開關全開，一起跑十年

底：fbad04cdd9＋r13＋信箱 r14、r15、r16 三個增量（都乾淨套上；已含 B 線情報各包）。
開關：falseIntel、intelForecast、intelEcho、lateWorldEvents、instructorAlbum、keepsake、sandtableV2、worldDigest、yearWrap、worldSeasonReport、ownerChangeFx、moraleWarn、idleHints、rosterChips、sortieNamePick、aboutYouFirst、restoreOwners、大地圖。
腳本：`TenYearPlayDriver` 加上每季打聽 120 檔、放一次假消息、第 2 年起出征兩次（`all-flags-driver.ts.txt`）。一次只跑一局。

## 結果（種子 11 新手流程、種子 12 舊流程，各 40 季）
| 項目 | 結果 |
|---|---|
| 卡住 | 無（兩局都到第 11 年春） |
| 主控台錯誤 | 0 |
| 兵糧、兵力、黃金、人口、民心出現負數或非數 | 無 |
| 同一季季報重複行、同一季重複提示 | 無 |
| 情報／假消息／出征 | 每局 40／40／72 次都成功 |

## 查過、不是問題
- 每年存讀檔比對有差異（同名卡 1→0、奧義上限出現）：讀檔時自動升星（`_settleStarUpStock`），腳本沒按升星彈窗才累積。
- 提示出現原始鍵 `sortie.leadBusy`：翻譯表有這個鍵，是測試環境沒載翻譯。

## 要注意
- **假消息可以每季對同一家連放**：種子 11 前六季都對魏放，四季連著「信了」。花費 200 銀兩、機率 0.5，沒有越放越不靈。選項：A 同一家放過隔一季（建議）B 連放機率遞減 C 不管。要裁。
- 季報幾乎每季都有一行假消息結果，玩家沒出征時「防備鬆了」沒有下文。

## 這次量不到
- **連續彈窗是否過多**：腳本把彈窗與畫面換成替身，第 1 年後幾乎記不到，不能當結論。
- 翻冊、信物、沙盤 `sandtableV2`、各演出是畫面功能，腳本沒打開它們，只能說開關開著不會讓換季出錯。
- 沒有實看。
