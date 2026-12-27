# 虎符主動戰法從不發生：查證與量測（1230）
## 結論
- 成立。`triggerTigerTallySkill`（BattleController.ts:2012）自 b83b821914 引入後，assets/scripts 全歷史沒有呼叫端，唯一呼叫者是測試（tests/BattleControllerSkillTargeting.test.ts:290）。
- 文件不符：g5.md G-1 寫「已接通」，同列又註明「目前僅測試路徑呼叫」。
- 會發生的是另一條路：12 個 battleSkillId 也在 tactic-library.json（一般戰法槽）與 ultimate-definitions.json（奧義）中，武將裝備後施放，不是虎符觸發。
- 接回自動觸發後，5 關 × 2 模式 × 100 場勝率前後相同。
## 1. 玩家看得到戰法名與說明的畫面
- 虎符卡面：TigerTallyComposite.ts:143、327、751；殼旗標 ui/shared/TallyPendingEffect.ts:5-6。
- 長按快覽（戰場列與總覽）：TigerTallyComposite.ts:156-166，文字取自 TallyCardPeek.ts:45-50。
- 兵種資訊面板：UnitInfoComposite.ts:80-83（戰場點單位）。
- 虎符詳情與典故：ui/core/SpiritTallyDetailView.ts:41、:62、:92。
- 招式名與說明（只在施放時）：shared/BattleSkillPresentation.ts:26-31。
- 圖鑑只顯示虎符名（EliteTroopCodexComposite.ts:280）；出兵短表只顯示缺兵缺糧（DeployComposite.ts:185）。
- 文字來源：規格 34 條說明寫死中文，core/config/TigerTallySpecTactics.ts:39-75。zh-TW、en、ja 都沒有 `battle.tally.<id>.desc`，英日介面仍是中文。
## 2. 實際生效的效果
- 被動（生效，需持有卡）：TallyPassive.ts:94-160 共 23 條；綁定 BattleController.ts:609-613、BattleScene.ts:301。
- 主動（生效，非虎符路徑）：tactic-library.json 12 條、ultimate-definitions.json 5 條。
- 殼（永不生效）：規格 19 條加裁定 2 條，BattleSkillProfiles.ts:801-812，`isBattleSkillImplemented` 擋下。
- 懸空（靜態推定）：四張手寫卡的 battleSkillId（tiger-charge 等，TallyCardCatalog.ts:108 起）無 profile；找不到時 `isBattleSkillImplemented` 回 true。
- 其他路徑：TallyDeployed 事件只寫戰報（BattleUIBridge.ts:1354）；BattleJournal.ts:21 只是名單。無以虎符 id 呼叫 castBattleSkill 的路徑。
- 數量：docs 寫 42，目錄實算 41。
## 3. Git 與文件
- b83b821914 引入函式與測試（當時名「直接發動」），無呼叫端；之後無提交新增或拿掉呼叫，是從未接。
- 99b2f9b8df（PROG-2-11124）：總 PM 裁決「虎符戰術自動觸發（被動），不做手動按鈕」，只改文字與測試名。
- side-session-notes/arrow-and-tally-entry-1207.md 不在 repo，未查證。
## 4. 自動觸發量測
- 假設：部署後下一次行動前每隊施放一次；施放者為主將；目標為最前排敵軍；名冊 y4.json 無虎符，推薦的 4 張手牌視為 1★ 持有。
- 工具缺陷：real-roster.ts 沒接 tallyInfoOf，虎符被動原本不生效；兩臂都已補。量測副本在 worktree `../tally`（未 commit）。
- 種子 20261227，每格 100 場。A＝現行，B＝A＋自動觸發。
| T（關卡） | guided A / B | auto A / B |
|---|---|---|
| 3（flood-fancheng） | 89 / 89 | 88 / 88 |
| 5（ambush-bowang） | 83 / 83 | 41 / 41 |
| 8（canyon-wakou） | 64 / 64 | 77 / 77 |
| 10（night-ruxu） | 67 / 67 | 57 / 57 |
| 12（encounter-001） | 89 / 89 | 93 / 93 |
- 原因：B 臂 guided 100 次 tally-wushuang 嘗試，0 次成功（no-target）；無雙符以主將為中心。auto 模式沒有虎符部隊被部署。未測施放者改為虎符部隊。
## 建議
- 「自動觸發」要先定施放者、時機與次數；g5.md 的「已接通」改為「未接線」。
