# 傅肜併傅彤自配對修正（fix.patch 相對 r9；紅 12/2 → 綠 14/0；四道守門全綠、tsc 0 錯）
- 已修：名冊師承/親代欄、dynamicRelations、relationEventKeys、friendshipPairs/ActionLog、familySynergy、pedigreeProbes、lifeBonds、lifeStory(pairs/big)、swornPacts(盟約/割袍)、idleProposals、generalMind(partnerId/partners/grudges)。
- 已修：lordDeeds 事蹟指向自己的紀錄、lifeProfile 大事與撞上紀錄(e)；生活圈關係 relations 原本就有濾（補測試）。
- 沒問題：lordSum(無對象)、好感/碎片等單人鍵、相性(即時計算不存)、婚配(兩人皆男，湊不成)、finalizedIds(單人 id)。
- 保留未動：lifeChildren 雙親同人、開蒙紀錄 mentorA=B（是孩子的紀錄，刪了會丟資料；要否處理請裁）。
- 沒查：lifeGossip 已看 id、mind requests.ref、npcMemory 文字、日誌/新聞/晨報、tournament、lifeWishClaimed、戰報類快照外儲存。
- 範圍外：與第三人的兩筆（如 fu-shou、fu-tong 各對關羽）在 dynamicRelations 等清單併後可能重複，非自配對，未處理。
