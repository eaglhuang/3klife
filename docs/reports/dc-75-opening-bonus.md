# dc-75：開場獎勵，做完邀約活動就能升小城

套用順序：cloud/v66-r29 → C 線 `city-codes-banquet-1228-r29`（6a2f09ed7c）→ dc-71～74（`git apply --3way`）→ `docs/patches/dc-75-opening-bonus.patch`。沒跑整套、沒看畫面。

- 做成邀約的那件活動時，根據地經驗補到「升小城所需」；一局一次（`storyMeta.seen`，沒加存檔欄位），只在 `openingStory` 與 `cityTribute` 都開、且根據地還是殘破小鎮時。開關在 `data/opening-story.json` 的 `activityBonus`。C 線一般數值沒動。
- 升級仍要玩家按：一起做事卡關掉後接著出「升級」卡。
- 開城市系統前就做完活動的存檔不會回補（不影響新開局）。
