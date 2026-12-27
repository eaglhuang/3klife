# 第一年改造五支換底（r2）

底：origin/cloud/stack-1228-b fec51b5955（該頭標示「開場信末句（3/5）」，前一批「黃巾保底軍糧（3/5）」也停在 3/5，可能還有後續推送）。
worktree：scratchpad/wt-r2（detached，未 push）。套用順序：ami-appear-1228b.patch → r2-youth-academy → r2-ten-after-turban → r2-first-year-no-defense → r2-first-year-walk → r2-winter-raid。
提交：d4bd7c0a8b a09223331f acf921e71f 9ee6ef4948 070decdfdc 1d02af601b 

## 衝突與取捨
- 只有六少年那支有文字衝突（LobbyScene 培育捷徑）。
- 學府第一年閘一律用新底 isAcademyClosedThisYear：拿掉我方的 academyOpensNextSpring 狀態牌、「學府明年春天開放」導引卡與其 4 個翻譯鍵；第一年點學府只出新底那一則提示。保留：第二年起六少年可入學、結業轉成年版、交情深者來訪。
- 不守城兩個提交併成一支。十連、夜襲沒有衝突。

## 「這一季的正事」對首年目標／夜襲（修在 first-year-walk 那支）
- 第一年春天本季目標做完後，隔年的「入學」（season 1）會被當成本季正事：firstYearSeasonFocus 加 nextYear 參數，第二年只看入學。
- 收下阿米十封不會完成「阿米的名帖」目標，秋季正事會一直掛著：改由 finishAmiLetters 回報（讀檔對帳也補），拿掉原本「黃巾後任一次抽卡」的替代判定。
- FirstYearSeasonTask 舊斷言改成九步表（冬天是夜襲、春天多一件認識六少年），加第二年春一案。
- 夜襲：冬季正事指向夜襲、按下去走出征，沒有衝突。

## 驗證
- tsc -p tsconfig.test.json 0 錯（在 fec51b5955 上）。
- 換到 fec51b5955 之前（e1c1d638c2）跑過 19 個 Suite 全綠；換底後重跑 AmiTenLettersFlow、FirstYearWalk、FirstYearWinterRaid 綠。全套沒跑。
- E-proto 85ef163bd0 的 ami-ten-letters-flow-test-1228b.patch：臨時套用，AmiTenLettersFlow 4/4 過；已移除，不在匯出內。
- RuleVersion.ts、主翻譯檔未動；共用規則指紋測試（十連、夜襲）交隊長升版，本次沒跑。

## 套用順序與狀態（底 fec51b5955）
1 ami-appear → 2 youth-academy → 3 ten-after-turban → 4 first-year-no-defense → 5 first-year-walk → 6 winter-raid。
3、6 改了共用規則，套入時需升版（RULE_VER）。全套：23293 過／2 紅（共用規則指紋＝待升版；tally_frame_white 框圖缺檔＝既有）。實機未看。
