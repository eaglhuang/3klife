# 糧倉（食物換糧草）— 底為 r7（3694ad5ec2）；fix.patch 相對 r7
- 做了：Model、糧倉彈窗（kit 共用元件）、雜貨鋪選單入口、測試、i18n 申請檔。開關 LIFE_GRANARY_ENABLED 預設關；無版號、命令、存檔欄位改動。
- 做法：不註冊 grain.exchange，客戶端串現有 item.count／item.consume／grain.grant（入糧失敗退回成品），成功後存檔。
- 匯率：沿用季末自動換糧的季節兌換表（非來源分支的固定 grainValue），等於「提早換、同價」。
- 驗證：相關 10 組 59 項全過（含 I18nMissingKeys、UiSelfDrawGuard、糧倉）；tsc 0 錯。未跑全套、未在實機看畫面。
- 差：伺服器不重演查核換糧（item.consume 與 grain.grant 仍是兩筆命令紀錄；本機存檔已用 holdActionSaves 併成同一筆寫檔（LifeGranaryAtomic 紅轉綠））；翻譯只有繁中後備；新 .ts 無 .meta。
- 送裁：① 正式命令 grain.exchange(.query)（ApiCommands＋RULE_VER＋指紋 lock）② 每季 120 糧上限（food-to-grain.json 暫定值；要存檔欄位，目前不限量）
- 送裁：③ 開關何時開 ④ 既有 settleFoodToGrainCapped 呼叫 grain.grant 沒帶 reason，實接必失敗（目前無人呼叫，本次未改）
- 玩家路徑（開關開啟後）：生活圈 → 雜貨鋪店內選單 →「糧倉」→ 每列「換 1」或「全換」。
