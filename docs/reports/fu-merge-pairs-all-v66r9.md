# all.patch（相對 r9，取代 fix/fix2）：紅 15/2 → 綠 17/0，四道守門全綠、tsc 0；idleProposals 併法不變
- 生活圈 relations.season：衰減用→取晚（shared/LifeProfileStore.ts:437）。
- lifeBonds.seasonIndex 喪偶：再婚冷卻→取晚（core/life/LifeBonds.ts:123）。
- lifeBonds.seasonIndex 結親／知己：起始→取早（core/life/LifeBonds.ts:226 首胎等待自結親起算）。
- dynamicRelations.createdSeason：起始→取早（core/systems/KinDynamicRelations.ts:100 只排序；衰減靠 decayRate，:111）。
- swornPacts.createdSeason／severedBy.season：建立／割袍起點→取早（core/systems/SwornPact.ts:144、166；未見衰減或冷卻使用端）。
- generalMind partners.lastSeason（core/mind/OfflineGeneralMindService.ts:377 淘汰最久沒互動）、friendshipActionLog season/last：最近一次→原本就取晚。
