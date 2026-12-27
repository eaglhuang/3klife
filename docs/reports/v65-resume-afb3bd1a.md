# v65 戰鬥接續獨立驗收（wt-v afb3bd1a95，開關已開）

## 結論：擋公開（第 1 項；修法很小）
實跑＝真 GameSession／大廳 check／結算窗方法＋假 localStorage、記憶體存檔、假領獎。沒引擎、瀏覽器、真機、真 IndexedDB。臨時測試已刪（留 out/v65/ZzV_r.test.ts.bak）。

## 1. 擋：打贏新關時 A、C 沒補上，暫存仍被刪（實跑）
- 檔：BattleResumeSession.ts:31-35、43-53（load 用記憶體算指紋）；BattleResume.ts:100-103（指紋不合＝丟）；GameSession.ts:11551（結算先改 clearedStageIds，才落盤）。
- 重現 C：暫存 battle-7 → 寫檔丟錯 → recordBattle(勝, 新 stageId) → 大廳 check → 回 rejected/save-changed，暫存清空，磁碟 0 筆。此時關頁＝整場遺失，重開沒得接，玩家還看到「存檔變了」類提示。
- 重現 A：領獎不回來 → 返回（等 8 秒被擋）→ 再按放行 → check → 同上。比已知的「存檔全部不寫」嚴重：連暫存都沒了，E 只補寫檔不會救回。
- 對照：敗仗（clearedStageIds 不變）暫存保留、寫好後才清，正常。既有測試 C 用空 entry、記憶體沒變，所以是綠的。
- 陣亡／收降改到名冊牌、隊伍裝備時同理（讀碼）。
- 建議：load() 遇到 battleId===lastBattleClaimId 且 battleClaimUnsaved 時保留暫存、不比指紋；補「勝＋新 stageId」測試。

## 2. 建議順手修：`_backRefused` 跨場殘留（實跑方法；節點重用是讀碼）
- ResultPopupComposite.ts:1129-1136。返回被拒 → 按再戰（寫好了）→ 下一場結算窗第一次按返回直接放行（事件 replay, back），A 的等待失效。再戰或開窗時歸零即可。

## 3. 低：盟軍去重 id 在歷史滿 12 筆後會撞（實跑 settle；「同季同國兩次」可達性只讀碼）
- GameSession.ts:3272 用 history.length 編號（上限 12，ally-aid-tuning.json:41）＋3174 去重。同季同國第二場得到同 id `ally-0-12-shu`，整場盟軍結算被略過（邦交停 18、無受傷／歷史）。冷卻只看武將，不擋同國另一將。改用 rewardSeed 或遞增序號。

## 通過
- B：領獎卡住超過時限磁碟 0 筆；回來後一次寫入（編號＋通關）。（實跑）
- C 敗仗：失敗→check 保留→重試寫成→清。（實跑）
- 盟軍同場兩次只算一次、軍師／副將放回、換裝備指紋不同：BattleClaimDurable＋Acceptance 實跑綠。重建順序（BattleScene.ts:335 先放回副手）讀碼；接回含副將的整場重播沒跑。
- 換裝備被拒接：兵糧／出征損耗在 recordBattle 才扣，體力也是，故等於打之前（讀碼）。例外：盟軍冷卻在開戰時已寫入（takePendingAlly），不退。拒接＝免掉這場懲罰，裝備未開放前只有舊檔碰得到。
- 兩分頁本次沒重跑（上一版實跑過，相關鎖未改）。

## 未驗
- 敗仗寫檔失敗後選「接回」：記憶體體力已扣，重播摘要可能對不上而丟暫存（推測，沒跑）。
