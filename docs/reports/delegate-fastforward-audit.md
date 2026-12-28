# 委任快轉／離線收益 只讀盤點

底版 fe7aeec738 + v66 r3 patch（已套用，--3way 有一處空白警告，無衝突）。路徑皆相對於 assets/scripts 或 tests。

## 1) 換季必須等畫面或點擊的地方
- 快轉與換季入口：ui/scenes/LobbyScene.ts:9457（_onClickFastForward）、10139（_onClickAdvanceSeason）。
- 季門與年終守城：_askSeasonGate 9773（按「前往」才出征）；_askUndefendedYearEnd 9790；_startYearEndDefense 9817 停在編制頁。
- 守城確認：_launchYearEndDefense 9892，需玩家按確認；諸侯來攻 _askLordDefense 9837（迎戰／先不理）。
- 換季前段：playFirstYearYearEndCard 10151、playYouthMeetsBeforeSummer 10164；SeasonPopupQueue 逐窗 await stepDone 10241。
- 自動彈窗：_pumpAutoPopups 10051 等 _eventModals.isIdle、頓悟小卡 asking、俘虜頁。
- 年終典禮：_openYearEndCeremony 5589，需看完領獎。

## 2) 已能由程式代選（tests/TenYearPlayDriver.ts）
- 代選（仍走真流程）：確認框一律按第一鈕 :536；偵查恆 true、天氣固定 SUNNY、場景計策不選、編制免選 :156-157；雙方 AI 代打 :214；單挑 autoReply :215。
- 代選（續）：學府每回合固定 TRAIN 輪替五屬性、事件選 A、辯論前三張 :295-300；提親一律接受 :514；開獎 accept :450；抓周取第一項 :457。
- 硬跳過（未走畫面也未代選）：年終典禮、結業演出、俘虜處置、頓悟小卡 SHORTCUTS 第 6 條（:19）；戰法表現、俘虜擒將、盟軍未帶（:15）；內政、任務、招募直接呼叫服務（:17）。
- 學府修習固定判成功（SHORTCUTS :17）；Ux 頁面自動按第一鈕 :95。

## 3) 戰鬥不開畫面能否算出結果
- 能：fight() :165-240 用 BattleController 無畫面跑整場（resolvePlayerTurn 等）；另有 core/systems/AutoResolve.ts 的 quickResolveOutcome 純數值推演（極速決戰）。
- 主將：整場模式有；極速決戰只用五維加三種特寫（陣前斬將、誘敵、義旗）。
- 虎符：遊戲由 BattleScene.ts:301 呼叫 bindBattleTallyInfo（TigerTallyStar.ts:109）注入星級與模板；無畫面驅動沒接（等同 1★無模板），接上即可。極速決戰未計虎符。
- 戰法與奧義：驅動配了支援戰法 :208；奧義由 castUltimate 自動放（BattleController.ts:1008）。極速決戰皆無。
- 單挑走 offerDuelChoice（:215）。場景計策（LobbyScene.ts:13361 _resolveSceneGambit，戰前讓玩家選）驅動直接跳過，需另給代選規則。
- 速度：TEN_YEARS=1 整段 27.7 秒，含 5 場出征與學府、內政；未獨立量單場，粗估低於 5 秒／場。

## 4) 統一「由誰決定」接口，最少改動
- LobbyScene 三處：_onClickAdvanceSeason 10139、_onClickFastForward 9457、三個 _ask* 窗（9773、9790、9837）。
- 出征：_chooseSortieMode 2418、_askScoutBeforeSortie 8871、_openFirstBattleLoadout 9443。
- 戰鬥：BattleController.setDelegateEnabled 800、offerDuelChoice／answerDuelChoice 3110／3119。
- 服務：chooseDomesticTask、chooseGrasp、respondMarriageProposal、unveiling.choose（驅動已在這四點直接呼叫，即現成切點）。
- 合計約 8 個呼叫點，可先在 AutoPopupStep 已有的 decision 旗標（LobbyScene 10051 附近）沿用。

## 5) v66 進行中項目：留接口的成本
- 年終典禮補做：已有接口，_reopenUnwatchedCeremony 9929、unwatchedCeremonyYear core/systems/YearEndSettlement.ts:35；沿用最便宜。
- 重複卡預設入帳：planSupportDuplicate shared/support/SupportRules.ts:230 已是純函式；決定點在 core/api/localserver/SupportCardEffect.ts:33，包一層即可。
- 諸侯來攻新規則：_lordDefenseDue 9861、_askLordDefense 9837、AutoPopupStep id 'lordAttack' 已存在；成本低。
- 守城詢問：_askUndefendedYearEnd 9790、_askLordDefense 9837 已存在，可直接當決定點。
- 食肆存檔：「食肆」全庫 0 命中，尚未在此底版；但 GroceryShopController.ts:30-31 已有 getSave／setSave，可直接接。
- 配偶母國來犯丙案：「丙案」0 命中，尚未在此底版；可沿 core/systems/SpouseSources.ts:63 spouseHomeNationOf 預留。
