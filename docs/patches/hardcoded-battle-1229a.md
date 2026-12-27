# 1229-a 戰場寫死中文改走 i18n.tr

- 底提交：1c751e7f6d75042dfccdc472b615461d808f3fcf（origin/cloud/stack-1229-a）
- 提交：68fb5b3946（worktree /tmp/claude-0/s/630551815126/scratchpad/wt-hc-battle，detached，未 push）
- 補丁：/tmp/claude-0/s/630551815126/scratchpad/wk/hardcoded-battle-1229a.patch

## 範圍與方法

- 用 TypeScript AST 掃 assets/scripts/battle/**/*.ts（311 檔），抓出含漢字的字串字面量（註解自動排除）：841 條。
- 排除已帶鍵與中文後備的呼叫（battleTr／hlTranslate／tr／appendLogTr、ExplainText 物件 {key,zh}、*_LABEL 對照表、FIXED_LINE_KEYS、TROOP_COUNTER_* 與 TALLY_UNIT_NAME_KEYS 等）、log／除錯（UCUFLogger、console、Error、this.warn、sink）、inspector tooltip、識別字比較（'男'/'女'、TALLY_UNIT_NAME_KEYS、RESILIENCE_TRAIT、SOURCE_TYPE_KEYS、GLYPH 字、敵方前綴表）。
- 結果：真正沒有鍵、又會顯示給玩家看的字面極少，多數已在別處走鍵。

## 改了什麼

| 位置 | 原字面 | 處理 |
|---|---|---|
| views/AwakeningReveal.ts formatAwakeningReveal | 鎖頭碎裂！【覺醒】{0} | 新鍵 battle.awakening.reveal_line；函式加可選翻譯器參數（不傳＝原文） |
| views/AwakeningReveal.ts awakeningFreezeTitles | {0} 覺醒！ | 新鍵 battle.awakening.freeze_title；同上 |
| shared/WisdomMeter.ts wisdomMeterText | 智謀 {0}/{1} | 新鍵 battle.strategist.wisdom_meter；可選翻譯器；StrategistHudView 傳入 HUD 翻譯器 |
| shared/SkillCastPresentation.ts skillBannerText | {0} 等 {1} 招 | 新鍵 battle.skill_banner.more；可選翻譯器 |
| shared/SkillCastPresentation.ts skillBannerText | {0}　{1}（施放者＋招式） | 沿用既有鍵 ui.dispatch.brief（zh 與三語完全相同） |
| views/SkillNameBanner.ts | （呼叫端） | 傳入 services().i18n.tr 的翻譯器 |
| views/BattleUIBridge.ts 快速檢視 title | 敵方主將／我方主將 | 沿用 battle.log.general_enemy／general_player |
| views/BattleUIBridge.ts 快速檢視 faction | 敵方／玩家 | 沿用 battle.log.side_enemy／battle.hud.player_default |
| views/BattleUIBridge.ts 中毒飄字 | 中毒（BattleUiFeedback.poisonHit.floatText 的值） | 顯示時 services().i18n.tr('battle.status.poison', …)；config 內的 zh 保留作後備 |
| views/BattleUIBridge.ts 結算物品名 | 教官券（fallback） | 沿用 item.name.mentorTickets |
| views/BattleUIBridge.ts 覺醒呼叫 | （呼叫端） | 傳入 awakeningTr（services().i18n.tr） |

新鍵申請：i18n-requests/PROG-hardcoded-battle-1229a.json（zhTW，4 鍵）＋ .translations.json（en／ja／zh-CN）。checker：無錯、無本批警告。

缺鍵時參數代入：I18nSystem.tr 的缺鍵路徑 `compose(resolveLocalizedStringOr(key, …, zhTWSource), args)` 會 fillI18nArgs，所以 {0}{1} 會被代入。

## 未改（列出不改）

1. core/systems/AutoPlay.ts 的 AUTO_PLAY_SKIP_LINE（在 battle 目錄之外）＋ BattleUIBridge 約 2273 行「（耗軍令狀 ×N）」拼接。前段原文不會走鍵，單獨翻後缺半句，需一起處理。
2. shared/SingleExecute.ts singleExecuteNoticeText：src 內無呼叫，只有測試引用（含「我方／敵方」字面）。
3. shared/WisdomMeter.ts WISDOM_SURGE_LOG：src 內無引用，只有測試。
4. shared/InBattleAscension.ts AscendSurge.label（士氣高昂等 5 個）：mergeAscendSurges 不取 label，src 無顯示點。
5. shared/TroopCounterTactics.ts 「怯戰」（roar debuff 的 name）：未找到顯示端。
6. views/BattleSceneLoader.ts DEFAULT 武將名（張飛／關羽／呂布／曹操）：僅在資料載入失敗時的後備；未確認顯示是否經 id 譯名。
7. shared/SkillCastPresentation.ts 招式名本身來自招式資料（非本檔字面），不在此批。
8. shared/TallyCardLabel.ts DEATH_OBTAIN_SUFFIX：用於 obtainHint 相等比對，屬識別字。
9. views/UltCutinDirector.ts artLabel：只出現在 warn 文字。屬 log。
10. views/BattleScene.ts、UnitRenderer.ts、BoardRenderer.ts、effects/BuffEffectPrefabController.ts：@property tooltip（inspector 用，非玩家可見）。
11. shared/AttackStyle.ts、MissingArtFallback.ts、SpineGeneralOverlay.ts、views/BattleSceneSetup.ts、TurnFlowManager 的 _guardTurnStep：開發診斷文字。
12. runtime/BattleCombatResolver.ts 的 svc.event.emit 戰報句：已由 TROOP_COUNTER_LINE_KEYS／TEMPLATES 對鍵（troopCounterLineLabel）。

## 測試

- `timeout 600 npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- i18n-requests-check（node tools_node/i18n-requests-check.js）：rc 0，本批無警告。
- 相關單元測試（AwakeningReveal、WisdomSurge、SkillCastPresentation、StrategistHud、SingleExecute）：通過。
- 全套 `I18N_BASE_REF=origin/cloud/stack-1229-a timeout 1800 npm run test:unit`（跑一次）：23782 通過、6 失敗、4 略過。
  - 1 條是本次改動造成：tests/AwakeningReveal.test.ts「戰場結算接到結算窗追加行」檢查原始碼字串 `formatAwakeningReveal(settlement.awakenings)`。已改成 `formatAwakeningReveal(settlement.awakenings`，單獨重跑通過。
  - 其餘 5 條是素材／清單類（GeneralArt、HallFullBleed、LayoutPlaceholderSize、StreetResidentHeadArt、TallyPanelUi），在底提交的 clean worktree 上同樣失敗，屬既有紅，與本次改動無關。
- 全套只跑了一次；awakening 測試修正後只重跑了該套件與 5 條素材套件，未再跑一次全套。
