# 民變改用治安分級（r5）
結論：**量不出來**。r5 沒有會變動的治安數值，「十年觸發幾次」沒有資料可算；本次 0 種子（未跑 sim）。
- 僅有 city-profiles.provisional.json 的 baseStability（靜態 44～70）；程式只做 0～100 檢查（CityProfile.ts:146），不結算、不進經濟存檔。
- 出巡算出的 security +2（OutingWriteback.ts:107）被丟棄：LobbyScene 只呼叫 commitOutingMorale；CityEconomy.ts:135 固定傳 security:0。
- 拿靜態值硬套：<20、<30、<40 都是 0 次；<60 有些城每季成立，無法靠門檻調出 1～3 次。
建議門檻（照規格，**未經實測**）：治安 <20 暴動。備選 A：<30（暴動邊緣即觸發）；備選 B：<40。三者都不能保證十年 1～3 次。
下一步需先裁：治安初值（可用 baseStability）、存檔欄位、每季增減（規格：苛稅 −25、天災未放糧 −20、仁德太守 +15；守軍加值未查到數字），
以及一般玩法何時會苛稅／天災（未查證程式有此二機制）。補完接進 TenYear 驅動後，才能量次數、定門檻。
舊 out/riot 的 sim.sh／job.sh 量的是民心（指向 wt-riot-sim），沒有治安可讀，故未沿用。
