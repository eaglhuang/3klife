# r55 原始代號外露掃描（唯讀）
- 範圍：r55 SHA 674c624c532683f63644b395cfcfbe022eebe281 的 assets/scripts（排序後前、後半，各一名唯讀 reader）
- 方法：git grep 與逐段讀碼；非完整窮舉。未改程式。排除 ServiceLoader.ts:333（已由 C2 修）與測試。
- 分類：(A) 武將名 (B) 城／店名 (C) 道具／兵符／技能名

## (A) 武將名
（逐條一行：檔:行｜畫面｜觸發情況｜查名函式或「無」）
前半：
- battle/views/UltCutinDirector.ts:218｜大招特寫名字 `generalName?.trim() || generalId`｜generalName 與 BattleUIBridge.ts:1870 都取不到｜無
- core/managers/GameSession.ts:10530｜信箱武將名 mindNameOf `?? generalId`｜武將不在隊也不在模板表｜本檔 nameOf（10497）
- core/managers/GameSession.ts:9278｜派遣面板 `roster.find()?.name ?? id`｜派遣武將不在名冊｜無
- core/managers/GameSession.ts:4704｜英靈卡產出提示 nameOfTemplate `?? id`｜名冊無此模板｜無
- core/managers/GameSession.ts:3576｜同盟援助 generalName `adultTemplateOf(id)?.name ?? id`｜模板查不到｜adultTemplateOf（同檔，位置未追）
- core/managers/ServiceLoader.ts:333｜排除（已由 C2 修）
- core/life/IdleProposalHost.ts:82｜閒置提案文字 `_name ?? id`｜武將不在 adults()｜無（可參考 GameSession.idleNameResolver，2940）
- battle/views/ComboDeployHintView.ts:146｜連攜提示 `names.get(id) ?? id`｜低信心：對象可能是武將或招式，來源未追｜無
- core/systems/DuelAftermath.ts:88｜決鬥名聲通知 `name ?? generalId`｜幾乎不缺，低優先｜無
- core/managers/GameSession.ts:12930｜薪俸離職名單 `nameOf.get(id) ?? id`｜低信心，畫面未確認｜nameOf（12920）
後半：
- ui/core/DestinyOpeningController.ts:180｜命運開場，roster 無此 id 顯示 id｜無
- ui/core/SortieSetupController.ts:845｜出征底列，查不到回 id｜無
- ui/coreux/FirstYearMeetPage.ts:30｜一年級相遇，回 generalId｜無
- ui/loading/LoadingHeroModel.ts:28｜載入畫面，name 缺回 id｜無
- 待確認可達性：ui/core/GeneralVersionGalleryController.ts:66-68（血脈台詞 Template_ID）；ui/fun/FunLobbyDirector.ts:117/148/204；ui/core/AcademyFlowController.ts:497/1753/3124（childId）

## (B) 城／店名
- core/managers/GameSession.ts:12753｜城市狀態 `cityName: cityId`｜需確認 view 是否另查名｜cityZhFallback（core/world/CityZhNames.ts）
- core/systems/OfficerPostSuggest.ts:200｜官職任命理由 `city.name ?? cityId`｜低信心：CityProfile 驗證未要求 name｜cityZhFallback
- ui/life/cocos/LifeProtoScene.ts:1255｜shopNameOf 缺時退回 venueId｜proto 場景，需確認一般遊玩是否走到｜shopNameFor（ui/life/LifeShopNameModel.ts:64）
- ui/world/SeasonParadeLayer.ts:298-301、ui/world/SeasonCycleMount.ts:266-269｜城不在 geo 時走 cityZhFallback，回 cityId｜cityName（ui/world/anim/WorldMapCityNames.ts:13）
- 店名：兩份掃描都未找到店名的 fallback。

## (C) 道具／兵符／技能名
- core/systems/ItemBagView.ts:61｜道具不足提示 `ITEM_DISPLAY_NAMES[id] ?? id`｜itemId 不在表中｜ITEM_DISPLAY_NAMES（core/systems/PlayerInventory.ts:46）
- core/systems/WishPool.ts:55｜許願池商品名｜同上｜同上
- core/systems/BattleAftermath.ts:177｜戰利品列 `ITEM_DISPLAY_NAMES[itemId] ?? itemId`｜注釋提到 PROG-2-1200 後新道具，風險較高｜同上
- battle/views/BattleUltimateHelp.ts:24｜出陣技能 `getSkill(id)?.label ?? id`｜getBattleSkillPresentation（shared/BattleSkillPresentation.ts:131）
- battle/views/BattleUIBridge.ts:1924／1991｜技能橫幅 `_castNameOf`｜resolveBattleSkillName 的 fallback 未確認｜getBattleSkillPresentation
- ui/components/VictoryResultPresenter.ts:69-73｜缺 i18n 且無 fallbackName 回 itemId｜本函式即查名鏈
- ui/coreux/WarehouseModel.ts:39、ui/core/GearSlotPickController.ts:208、ui/coreux/GearDropChoice.ts:39、ui/coreux/PrisonerGearNotice.ts:26｜裝備定義缺時顯示 gearId；WarehouseModel 另在缺鍵時顯示翻譯鍵名｜gearDefinitionOf（core/systems/GearDefinitions.ts:116）
- ui/core/HeirArtsNotice.ts:11｜heirUltimateName 回 id｜無（戰場用 ultimateDisplayName，battle/shared/UltimateNameLabel.ts:14）
- ui/general-detail/GeneralDetailModel.ts:349、ui/components/general-detail/GeneralDetailSkillsChild.ts:283｜奧義缺定義回 ultimateId｜同上
- ui/core/SortieSkillHint.ts:109/116｜回 id｜同上
- ui/core/SortieSetupController.ts:805/949/1027｜兵符卡缺定義回 cardId｜無

## 未覆蓋與注意
- 國名類（如 RivalDiplomacyController.ts:112）不在 A、B、C，未列。
- 低信心項已在條目內標註；需逐條以實際資料或執行驗證後才能定為外露。
- 兩位 reader 皆未追完整呼叫鏈，「查不到」的觸發條件為讀碼推論。
- 未改程式，未寫其他檔。
