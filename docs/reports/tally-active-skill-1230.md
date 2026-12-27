# 虎符主動戰法從不發生：查證與量測（1230）

## 結論
- 成立。`triggerTigerTallySkill`（BattleController.ts:2012）自 b83b821914 引入後，assets/scripts 全歷史沒有呼叫端，唯一呼叫者是測試（tests/BattleControllerSkillTargeting.test.ts:290）。
- 文件不符：g5.md G-1 寫「已接通」，同列又註明「目前僅測試路徑呼叫」。
- 會發生的是另一條路：12 個 battleSkillId 也在 tactic-library.json（一般戰法槽）與 ultimate-definitions.json（奧義）中，武將裝備後施放，不是虎符觸發。
- 舊版工具試接（5 關，tally-wushuang）：嘗試 100 次全部 no-target，0 次放出，勝率無差，沒量到效果。
- 新版試接（3 張、3 關，見第 4 節）：有放出，但勝率差都在 ±5 點內，單格 n=100 不足以下結論。

## 1. 玩家看得到戰法名與說明的畫面
- 虎符卡面：TigerTallyComposite.ts:143、327、751；殼旗標 ui/shared/TallyPendingEffect.ts:5-6。
- 長按快覽（戰場列與總覽）：TigerTallyComposite.ts:156-166，文字取自 TallyCardPeek.ts:45-50。
- 兵種資訊面板：UnitInfoComposite.ts:80-83（戰場點單位）。
- 虎符詳情與典故：ui/core/SpiritTallyDetailView.ts:41、:62、:92。
- 招式名與說明（只在施放時）：shared/BattleSkillPresentation.ts:26-31。
- 圖鑑只顯示虎符名（EliteTroopCodexComposite.ts:280）；出兵短表只顯示缺兵缺糧（DeployComposite.ts:185）。
- 文字來源：規格 34 條說明寫死中文，core/config/TigerTallySpecTactics.ts:39-75。zh-TW、en、ja 都沒有 `battle.tally.<id>.desc`，英日介面仍是中文。
- 殼卡怎麼寫（19＋2 張）：卡面與總覽的標籤位顯示「效果待補」（zh-TW 鍵 ui.tally.card.pending_effect，TigerTallyComposite.ts:1068；TallyCardStyle.ts:188-210 灰化）；長按快覽的效果欄也改成「效果待補」（TallyCardPeek.ts:63）。但兵種資訊面板（UnitInfoComposite.ts:80-83）與詳情摘要（SpiritTallyDetailView.ts:62-66）仍照規格印原文，例如「蠻勇：基礎攻防血較步兵高 10%（暫定，特殊戰法待定）」。沒有「尚未生效」字樣。玩家容易以為只是小字未補，而不是完全沒效果。

## 2. 實際生效的效果
- 被動（生效，需持有卡）：TallyPassive.ts:94-160 共 23 條；綁定 BattleController.ts:609-613、BattleScene.ts:301。
- 主動（生效，非虎符路徑）：tactic-library.json 12 條、ultimate-definitions.json 5 條。
- 殼（永不生效）：規格 19 條加裁定 2 條，BattleSkillProfiles.ts:801-812，`isBattleSkillImplemented` 擋下。
- 懸空（靜態推定）：四張手寫卡的 battleSkillId（tiger-charge 等，TallyCardCatalog.ts:108 起）無 profile；找不到時 `isBattleSkillImplemented` 回 true，UI 也不標殼。
- 其他路徑：TallyDeployed 事件只寫戰報（BattleUIBridge.ts:1354）；BattleJournal.ts:21 只是名單。沒有以虎符 id 呼叫 castBattleSkill 的路徑。
- 數量：docs 寫 42，實算 41（手寫 6、規格 33、裁定 2）。

## 3. Git 與文件
- b83b821914 引入函式與測試（當時名「直接發動」），沒有呼叫端；之後沒有提交新增或拿掉呼叫，是從未接。
- 99b2f9b8df（PROG-2-11124）：總 PM 裁決「虎符戰術自動觸發（被動），不做手動按鈕」，只改文字與測試名。
- side-session-notes/arrow-and-tally-entry-1207.md 不在 repo，未查證。

## 4. 試接量測（新版）
- 量測副本：worktree `../tally`（detached，origin/cloud/stack-1230-a = 76cb31fa8b），未 commit。工具補 tallyInfoOf（原工具沒接，虎符被動不生效），手牌假設 1★ 持有。
- 名冊 roster/y4.json 無虎符，手牌＝指定那張（取代同兵種一張）。種子 20261227，每格 100 場，guided＋auto，單程序。
- 規格草案（只寫不做進遊戲）：施放者＝裝該虎符的部隊；時機＝上場後第一次有合法目標時；每場每張一次。
- 試接實作：每回合檢查，第一次成功即停，沒有合法目標下回合再試。
- 偏離規格：施放者仍是主將（dispatcher 以 ownerUid 解析武將，不接受部隊為施放者），未測部隊施放者。
- 表格為 A（放手牌不觸發）／B（放手牌＋觸發）；guided 勝率，括號為 B 的放出次數與第一次施放平均回合。

| 卡（類型） | T3 | T5 | T8 |
|---|---|---|---|
| 陷陣符 defense-pierce（單體傷害） | 86→87（放出 100，第 1 回合） | 83→83（未部署） | 64→69（放出 100，第 1 回合） |
| 無雙符 wushuang（周身範圍，擊退） | 89→87（放出 97，no-target 405，首次放出平均第 4.8 回合） | 83→78（放出 99，no-target 205，首次平均第 3.0 回合） | 64→65（放出 68，no-target 299，首次平均第 3.7 回合） |
| 麒麟符 counter-weak（友軍反擊強化，增益型） | 89→89（未部署） | 79→79（放出 100，第 1 回合） | 64→64（未部署） |

- 回合數：陷陣 T8 12.6→12.6；無雙 T5 8.1→7.2；其餘多數不變。
- auto 模式全部格子 A＝B（虎符部隊一次都沒被部署，見下）。
- 解讀：單格 n=100 的勝率標準誤約 ±4.6 點，上表差異多數落在雜訊內，不能說有效或無效。「沒影響」的說法不成立；真正看得出的是 no-target 比例高，無雙符約六到八成失敗。
- 0 次放出的原因：未部署（該關 guided 沒有用到該兵種，手牌不被選中，推定）；auto 模式未部署（已量到；原因推定為委任路徑不帶虎符手牌）。

## 建議
- 規格草案的施放者要改成「部隊本身」，dispatcher 目前不支援，需先實作；否則無雙符類範圍招會大量 no-target。
- 「自動觸發」要另定次數與觸發時機（本次只用上場後第一次），再處理懸空 id 與殼。
- g5.md 的「已接通」改為「未接線」，直到決定完成。
