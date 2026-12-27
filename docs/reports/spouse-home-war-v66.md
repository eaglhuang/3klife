# 配偶母國來犯：天下戰事補 SP2（基底 76cb31fa8b）
## 改動（GameSession.ts、SpouseWar.test.ts；fix.patch）
- 諸侯向玩家宣戰當下呼叫 beginHomeWar（QA 塞戰事入口新塞時也呼叫）。
- 守城戰結算後、換季後、外交改寫後掃描解除；該國仍在打玩家時 endHomeWar 不解除（避免提早出征、之後重扣）。
- 收兵／逾時／滅國／天下大亂後由掃描解除；占用本來就存在存檔，重開不重扣。未加存檔欄位。
## 驗證
- 追加：2175a24b3 上 SpouseWar/PlayerWarPace/LordWarDefense 28/28；更新後 76cb31fa8b 上 16/16、tsc test 0 錯；fix.patch 兩個基底都可套。以下全檔型別與全套是改測試前、在 76cb31fa8b 跑的。
- 新增 2 案：舊程式紅（2 fail）、新程式綠；相關 9 套件 98/98。
- tsconfig.test.json 0 錯。assets/scripts 全檔（tsconfig.all.json，不提交）：TS2304／TS2552 = 0；其他型別錯誤見 tsc-all.log（GameSession.ts 0 個，未逐一對基底比）。
- 全套：23957 過、5 紅、4 略；同 5 紅在基底重現（缺圖、清單過期：GeneralArt、HallFullBleed、LayoutPlaceholderSize、StreetResidentHeadArt、TallyPanelUi）。
## 沒把握／限制
- 更正：「諸侯不會對玩家宣戰」只適用舊基底 76cb31fa8b（不含大地圖）。2175a24b3 上入口是換季 _tickRivals → _tickWorldLords → runWorldLordSeason 發 warDeclared（節奏見 PlayerWarPace：第一年不來、交情 ≤0 且未結盟、不連兩季、第2年春夏緩衝）；另一入口只有 qaLordWar。兩者本補丁都擋到。
- 測試造宣戰：交情 −30、各家留一城、逐季推進。2175a24b3 規則全開即宣戰（已驗拿掉退路仍 7/7）；舊基底看不到玩家交情，才退而關 needJustCause。
- 只在「宣戰當下」處置：修正前已在打的舊存檔戰事、戰事中途才成婚的配偶，不會補擋。
- 戰事中玩家出征該國後，若戰事結束時雙方仍是 atWar，配偶維持不出戰到議和（舊路是出征後即解除）。
- 總開關由開轉關的存檔，占用要到下次換季或外交改寫才解除。
- 守城戰按「先不理」時，配偶到敵軍收兵（最多 6 季）前都不能出戰任何戰鬥（沿用舊路的全面擋出征）。
