# dc-29 好感上限補漏（要進 r6）

底：v66-on-fe7aeec738-r5。GameSession.ts：學府外出相遇好感寫入（_applyOutingBondWrites）與夫妻好感加成（grantSpouseBond）原本直接呼叫 giftToFemale，繞過每季 20；改走同一個上限。測試 tests/SeasonCapBypass.test.ts（2 過）；SeasonFriendshipCap、AcademyEncounterBond、SpouseWar 過；tsc 見回報；未跑全套、未實機。

沒改：傭兵試用好感（MercenaryTrialDay，每日 +10 上限 60）。結義需要 6 天累到 60，套上限就永遠達不成。它經 max() 會算進結緣情意，要不要分開請總PM 裁。
