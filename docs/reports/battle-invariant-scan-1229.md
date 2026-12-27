# 戰場不變量大掃描（1229）

## 跑了什麼
- 工作樹：`../scan`（detach origin/cloud/stack-1229-a，水攻修正已套用：BattleTacticBehavior.ts 迴圈開頭 state.units.has 檢查）。掃描器 `tools_node/scan/inv.ts`（未提交）。
- 名冊：y4 快照（y2、y6 未跑）。編制：遊戲一鍵推薦；STUFF 組為刻意塞滿（玩家只帶連環/推擠/反擊虎符，敵將輪替 pang-tong、wang-ping、jia-xu、zhao-fan、dian-wei、lu-su）。
- 矩陣：14 關卡 × 7 戰術（normal、fire、flood、rock、ambush、night、siege）× 8 天氣（SUNNY、RAINY、FOG、WINDY、NIGHT、THUNDER、SNOW、SANDSTORM）× 3 模式（slow、guided、auto）× 100 種子 = 235,200 場。另 STUFF 組 14 × 7 × 3 × 100 = 29,400 場。合計 264,600 場，全部跑完，無 nosortie、無 FATAL。
- 檢查：格子↔單位一致、越界、重疊、死兵在 units 內、HP／SP／城寨 NaN 與負值與超上限、階段例外（phase-threw）、console.error/warn、回合上限、同種子重跑（前 5 種子）。掛在 BattleRuntimeOrchestrator.executeTurnCycle 的每個階段執行器（外部包裝，未改遊戲碼）＋每次 resolve／finalize 後。
- 對照組：未修正的 origin 工作樹（已刪）跑 flood-attack＋塞滿組 200 場，出現 ghost-cell 514 次、phase-threw 14 次，證明掃描器會抓到該舊 bug。

## 沒涵蓋
- 名冊只用 y4；y2、y6 未跑。
- terrain 未掃（關卡原值）；weatherSchedule 用原值，不覆寫。
- 召喚（tactic-summon-militia）：目前虎符目錄與武將技能中找不到可帶出的來源，未實際觸發。
- 反傷類戰法：未找到可編入的來源，未涵蓋。
- 「盟軍援軍場」：encounters.json 中未找到獨立條目，未單獨列入。
- 慢速模式幾乎全敗（0–5%），屬玩法設計現象，非不變量問題，未深究。

## 違規表（全部為同一種：hp-over-max，0 次 ghost-cell、phase-threw、console、超回合、重跑不一致）
| 檢查 | 根因（檔案:行） | 關卡（有命中） | 模式 | 場次（seed-組合） | 發生率 |
|---|---|---|---|---|---|
| hp-over-max（玩家主將單位 currentHp > getEffectiveMaxHp） | BattleGeneralDuelFlow.ts:545（挑戰方同步）、:516（守方同步）；縮放來源 BattleTileBuffLifecycleManager.ts:121–122 → TroopUnit.ts:194–195 applyHpDivide | yellow-turban-outskirts 351、first-year-winter-raid 334、theme-flood-fancheng 106、theme-canyon-wakou 86、defense-tier-2 86、extreme-guan-yu 76、encounter-001 72、extreme-lu-bu 63、theme-night-ruxu 60、encounter-002 57、defense-tier-1 52、extreme-cao-cao 49、defense-tier-3 48、theme-ambush-bowang 20 | guided、auto | 1,460 組合-種子（普通 1,257；塞滿 203） | 約 0.55%（1,460 / 264,600 場） |

- 相同 HP 在 slow 模式從未出現（slow 不進單挑）。
- 單挑後主將 HP 直接寫回單位，未經 maxHpBonus 縮放；例：max 344 = 1722 ÷ 5，hp 寫成 1722。

## 判斷
- 真遊戲流程會發生：是。玩家主將踩到 hp-divide 類地塊 buff（TileBuff）後被縮放，之後單挑把未縮放的 GeneralUnit HP 寫回單位，等於吃掉該 buff 效果，且單位 HP 超上限。非掃描器用法造成（驗證：BattleController 正式流程 + RC stack 指向 BattleGeneralDuelFlow.ts:545）。
- 修法：需要規則決策，未套用。(a) 讓 GeneralUnit 也受 tile buff 縮放，會改變單挑與場上數值（規則變更）；(b) 同步時改為依單位 effective max 重算，僅修顯示與上限，但會改變場上戰鬥結果，也要決策。不建議只夾 clamp（會讓單位與主將 HP 脫鉤）。

## 水攻修正驗證
- 修正後 264,600 場：ghost-cell 0、phase-threw 0；未修正對照組出現 514 次 ghost-cell。水攻舊 bug 在本矩陣中不再出現。
