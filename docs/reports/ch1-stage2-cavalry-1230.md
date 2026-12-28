# 第一章 encounter-002 騎2 補丁（1231a）
## 結論
- 騎2 = 敵方開場只留一隊騎兵於第 2 路（原 弓0、步2、弓4），敵將曹操與 FOG 不變。資料只改 encounters.json 一處，沒有產生檔。
- 第 2 年冬名冊（每格 200 場，Wilson 95%）：引導 19.0%→58.0%，代打 29.5%→33.5%，熟手 19.0%→58.0%。與舊報告數字相同。
- 第 1 年名冊：原版已 97%，騎2 為 98%，幾乎沒有差別；騎2 的影響主要在第 2 年以後的名冊。
- 測試：新測試 tests/Ch1Stage2Cavalry.test.ts 通過。tsc 無錯；type-check 與基底相同（6 條既有錯誤）；指紋不變（只納 .ts）。全套單元測試 24296 過、1 失敗（I18nPermission，基底同樣紅）。
## 量測設定
- 原版 = 基底 0a3a014a66（fe7aeec738＋r3）；新版 = 基底＋補丁；同種子成對。
- 第 1 年名冊：TEN_FY=0 跑一年，Y1S2 開打 encounter-002 前快照（roster/y1-fy0.json，19 人）。TEN_FY=1 的第一年流程不會遇到這關。
- 第 2 年冬：roster/y2.json（28 人）。引導=guided、代打=auto、熟手=exA（舊報告定義；本次依括號描述實作：第 1 回合即出陣、敵最多車道先派）。種子 20261227 起，每格 200 場。

| 名冊・模式 | 原版 | 騎2 |
|---|---|---|
| 第1年・引導 | 97.0%（93.6–98.6） | 98.0%（95.0–99.2） |
| 第1年・代打 | 99.5%（97.2–99.9） | 98.5%（95.7–99.5） |
| 第1年・熟手 | 97.0%（93.6–98.6） | 98.0%（95.0–99.2） |
| 第2年冬・引導 | 19.0%（14.2–25.0） | 58.0%（51.1–64.6） |
| 第2年冬・代打 | 29.5%（23.6–36.2） | 33.5%（27.3–40.3） |
| 第2年冬・熟手 | 19.0%（14.2–25.0） | 58.0%（51.1–64.6） |

## 注意
- 同名冊同種子是成對樣本，Wilson 區間假設獨立，只能參考；每格只有一個種子段。
- 副作用：StageRematch.ts:76 會把基礎部署複製到第 10 年重打，encounter-002 重打也會從 3 隊變 1 隊。本次未改，需裁決。
## 文字與兵種同步（查過／改了）
- 查：encounters.json 關卡名／主題／對策（無兵種字）；battle-first-sight-tips.json（通用，騎兵提示已存在）；ScoutAutofillBinding、LobbySortieSetup（由資料推導，自動跟上）；zh-TW／zh-CN／ja／en（無本關文字）；duel-taunts、enemy-last-words、ai-general-templates、ai-profiles（曹操通用，無舊兵種）。
- 改：encounters.json 一處；tests/SpineSharedAtlas.test.ts（原硬寫 bow+infantry，改讀資料並排除騎兵，與圖集建置一致）。
## 檔案
- 補丁：3klife/docs/patches/ch1-stage2-cavalry-1231a.patch（含新測試；已驗證可套用到基底）
- 模擬工具（暫時、未 commit）：scratchpad/run/ch1-sim.ts；輸出 scratchpad/run/sim-*.txt
- 工作樹：scratchpad/p1（新）、scratchpad/p1o（原）
