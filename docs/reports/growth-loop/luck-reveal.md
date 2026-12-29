# 運（LUK）揭曉規格提案

1. 狀態：規格提案，未實作。基底 commit 78e744fe1d。

2. 玩家做什麼：名聲累積升將階，升到指定階後，武將的運（LUK）數值可見。

3. 哪一階揭曉：
   - 規格未定，建議值為第 3 階（雜號將軍，門檻名聲 600）。
   - 理由：程式 LUK_REVEAL_LEVEL=46 與規格的等級 45/46 說法不一，PM 未裁示前，不宜直接沿用等級。第 3 階位於中段，需要一定名聲累積，但不至於太晚。節奏數值未驗。
   - 候選：第 0～5 階，稱號見第 7 點。

4. 存檔欄位：推薦零欄位。揭曉判定只讀 generalRank（GeneralUnit.ts:425-426，缺值視為 0）。
   - 判定式：generalRank >= N（N 為 PM 定的階數）。
   - 揭曉判定可以只讀 generalRank，不需新欄位。

5. 會動到的畫面（引用派工單事實，未重查）：
   - LuckVisibility.ts:25 isLukVisible 目前只看 isVisible；:21 TODO；:14 LUK_REVEAL_LEVEL=46。
   - 讀取點：ui/components/GeneralDetailOverviewMapper.ts:347；ui/components/character-ds3/CharacterDs3StatsChild.ts:103、:384；ui/components/general-detail/GeneralDetailStatsChild.ts:304-309；ui/core/LineageCompareModel.ts:130；ui/general-detail/GeneralDetailModel.ts:153-168；ui/core/LuckTexts.ts:21、:57。
   - 名冊：ui/components/GeneralListComposite.ts（數值與 ColLuk 欄頭，已有 r55 補丁）。

6. 與既有規格的差異（待 PM 裁示）：
   - 程式：LuckVisibility.ts:14 LUK_REVEAL_LEVEL=46；:21 TODO；isLukVisible 只看 isVisible，缺值即隱藏，不看等級。
   - 規格 A：運氣系統.md:120。
   - 規格 B：運氣LUK三重修正模型與Phase3紫色因子可見性解鎖規格書.md:25、:44、:95；TC-LUK-01 寫等級 45 遮罩、46 揭露。
   - 規格 C：運氣LUK屬性模型與紫色因子等級上限推進規格書.md:28，寫 Lv45+ 遮罩。
   - 差異：規格之間 45/46 說法不一。程式與規格用等級，本提案用將階，需 PM 定。

7. 將階事實（引用派工單，未重查）：
   - GeneralRankProgress.ts:13 門檻 [0,100,300,600,1000,1500]，共 0～5 六階。
   - :16 稱號：0 牙門草莽、1 裨將校尉、2 偏將軍、3 雜號將軍、4 四征四鎮將軍、5 上將軍。
   - :97-106 gainGeneralFame 只升不降。
   - :21-31 名聲。
   - 升階事件：GameSession.ts:14148-14150。
   - 官職系統.md:197-212 的 K-1 表與程式一致。

8. 不可逆與風險：
   - 目前全專案沒有 lukVisible 寫入點（GeneralUnit.ts:361 只宣告）。揭曉前所有武將都隱藏。
   - 若改用將階判定，既有武將若已達門檻，載入後會一次全部揭曉。判斷條件：
     (a) 存檔中 generalRank >= N 的武將數；
     (b) 一次性揭曉是否可接受（需 PM 同意）；
     (c) 若 generalRank 未存檔，讀檔後全部歸 0，會退回隱藏。
   - 名聲只升不降，揭曉後不會因此回收。

9. 未驗與待決：
   - 存檔序列化未確認：rank 是否確實存檔，沒找到已確認證據（未查）。
   - Lv46 與將階二擇一，由 PM 定。
   - 實機未看。
   - 揭曉節奏數值未驗。
