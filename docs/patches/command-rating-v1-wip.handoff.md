1. 做到哪：六項因素的評價來源已在既有統軍表中；本次只新增 tests/CommandRating.test.ts 的 2 個測試，未改公式與權重。
2. 裝備：已接（係數 1，接大廳 equipGain）。
3. 傳承奧義：已接（係數 1，接 ultimateSlots）。
4. 戰法、世家、道具、人脈：未實裝，係數 0，守門通過，大廳沒有輸入。
5. 學府、虎符：既有，已在公式內。
6. 測試：CommandRating 等 8 個相關檔 68 passed 0 fail；i18n-requests-check OK；tsc 0 errors。全量 test:unit 未跑完（逾時）。
7. 還缺：打開前需 ?troopCommand=1 才有統軍乘數；戰法、世家、道具、人脈的大廳輸入未接。
8. 注意：權重表實際在 assets/resources/data/troop-command.provisional.json，不是 command-grade.provisional.json（後者只有級距）。
9. 下一步：決定戰法、世家、道具、人脈的輸入來源，再接入公式；全量 test:unit 補跑。
10. 狀態：WIP，未套用到任何分支，未過全量測試。
