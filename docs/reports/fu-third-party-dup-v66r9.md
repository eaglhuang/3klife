# fix2.patch（相對 r9+fix）：紅 14/2 → 綠 16/0，四道守門全綠、tsc 0；只併「原指 fu-shou 併進原指 fu-tong」
- dynamicRelations（同對同類）：親密度、decayRate 取高，建立季取早；lifeBonds（一對一筆，沿用現有規則）：widowed>married>confidant，同類取早。
- swornPacts（成員相同）：建立季取早、割袍旗標聯集（有即失效，取早）；severedPairs、relationEventKeys、pedigreeProbes 去重。成員不同的盟約不併。
- 生活圈 relations（同對象同種類）：強度取絕對值大者（仇恨為負）、季取早、老仇旗標保留；早季會讓衰減較多。不同種類不併。
- idleProposals：規則是一人一季一筆，留進度較後者（settled>accepted>failed>declined>pending），類型不同也併。
- generalMind partners/grudges、friendshipPairs/ActionLog：原有併法已取高不相加（lastSeason 是最近一次，取高而非取早）。
- 不併（事件流水）：事蹟、大事、lifeStory pairs/big、mind events/requests；併鍵時照季序接起、相同內容也不刪（pairs 讀檔時仍依既有上限留 3 件）。
- 不適用：familySynergy 鍵是世家 uid、不含武將；lifeChildren、開蒙紀錄屬孩子紀錄，未動。
