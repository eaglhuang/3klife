# 武將頭像借還修正報告（底 26b1d33219）

覆核後另補一處競態（三個呼叫端過期後不再借）；最後全測 23454 過、1 紅（虎符框缺圖）。
另一個次要、未修（推定）：結算窗收掉後，下一場若沒有主將，頭像會空白。

## 作法
- 新增 `ui/core/AvatarBorrows.ts`：`borrowInto(node, borrow)` 把借到的圖綁在顯示節點上。新圖到手才還舊的；節點銷毀全還；被蓋掉的晚到回應當場還；`dropBorrow` 手動還。停放的大廳節點沒銷毀，所以不還（監聽不帶 target，停放清理會保留）。
- `GeneralAvatarLoader` 新增 `borrow*` 版本（每次借對應一次 `releaseSpriteFrame`）；Q 版裁臉借住原圖那一份。C 線的 `borrowGeneralPortrait`／`PortraitBorrows` 本底已有，未改。
- `ResourceManager`：同一路徑同時載兩次時，原本引擎引用多加一次放不掉（貼圖退路則會換掉快取那張，先借的人還不掉）。已修。

## 清單捲一輪借用數（測試實跑，40 列、直式、視窗 500／列高 100）
| | 起點 | 捲到底再回頂 | 最高 |
|---|---|---|---|
| 修前 | 7 | 40 | 40 |
| 修後 | 7 | 7 | 9 |

## 呼叫端歸還時機（以下除註明外，節點銷毀都會還）
| 呼叫端 | 其他歸還時機 |
|---|---|
| GeneralListComposite（清單） | 捲出視窗、hide()；重排時舊列銷毀 |
| GeneralQuickViewComposite | 換人、hide() |
| ResultPopupComposite（含預載） | 換主將、hide() 淡出完；預載另在 onDestroy 還 |
| GeneralRingAvatar／AvatarFrame | 換人、空格、clear() |
| BattleSupportRow | 換人；彈卡另在 closeCard() |
| BattleHUD／BattleArtController | 換人（改用非頭像圖時也還） |
| VictoryResultComposite | 換人、空欄 |
| UxPainter（頭像、Q 臉、立繪） | 格子換人、清格、_releaseHero |
| BloodlineTreePanel、RelationGraph | 重填、空卡 |
| CeremonyPodiumView／YearEnd 群眾 | 換榜換人、空柱與空膠囊；群眾多出的隱藏格不還 |
| FunStageView（舞台、說話者） | 換人、舞台結束 |
| AvatarTalkBubble（原 Map 長期快取） | 換人、泡泡收掉 |
| PopupGeneralSpeaker | 換人、hidePopupSpeaker |
| UiTalkDialog（大廳對話框） | 下一位說話時 |
| GachaFlow（十張卡、主角、確認框） | 換輪換人、空卡 |
| GeneralNameTag | 換人、hideGeneralNameTag |
| LobbyScene（主將、列頭像、立繪框、結緣、卡池橫幅）、LobbyHallScreenBinder | 換人；無主將時還 |
| HallMissionReportStack、SkillExplain、敵方軍師、EventModal、DailyReport、遺言台詞、巡遊特寫、LeadSelect、ChildGrowth、DestinyShop | 換人或節點重建 |
| AcademyEnrollPage／FormationPage（探圖） | 換人（綁在框節點上） |

## 沒改／仍不會馬上還（重要）
- **只用 `active=false` 關掉的畫面**（多數大廳宿主、年終典禮、對話框、結緣、轉蛋頁等）：借用留到換人或節點銷毀。沒有在 onDisable 還，因為停放也走 onDisable，分不清會誤還停放畫面。要做到「一關就還」需逐畫面接明確的關閉點並在重開時重借。
- 學府四類檔：沒有呼叫 GeneralAvatarLoader。`AcademyMobileArt`／`AcademyMobileLessonScene` 走自己的載圖（後者用 releaseByTag），未動。
- 開場六立繪 showcase：C 的 `PortraitBorrows`，沿用；其退路小頭像改由節點持有。
- 不經本載入器的頭像／小人路徑（本次未查借還）：GeneralPortraitPanel、GeneralArt 使用者、life 層（LifeActorHead／LifeLayerUi／街道 NPC）、WorldMapQFaces、戰場 Standee／UnitChibi、血統鏡圖。
- BattleHUD／BattleArtController 的 `BATTLE_ART_TAG` 立繪退路與佔位圖照舊（離場 releaseByTag）。
- 指紋範圍不含本次改到的檔，沒有退回任何戰鬥檔。

## 測試
- `tests/AvatarRelease.test.ts`（真 ResourceManager，只換 `resources.load`）：修前 0/5、修後 5/5。涵蓋清單捲一輪、兩處借一處關、晚到回應、快速換人＋關閉、同路徑併發載入。
- 隨改名調整斷言：TalkDialogLayout、PopupSpeakerLine、GachaPullCurrency、BloodlineTreeAvatarBudget；CoreUxPortraitShare 替身補 `releaseSpriteFrame`（逐持有者）。
- tsc（tsconfig.test）：通過。
- 全測：23454 過、1 敗、4 略過。唯一紅燈是虎符框缺圖（TallyPanelUi，雲端已知）。紀錄在 `../out/avatar/full.log`。

## 沒把握
- 沒有編輯器，`NODE_DESTROYED`、decRef 後的實際釋放與畫面表現未實機驗證。
- 同一節點換人而新的那位沒有任何圖時，舊圖繼續借著（畫面可能還掛著），到下次換人或銷毀才還。
- 清單／名單縮短後被隱藏的多餘格子，若當時載入尚未回來，隱藏節點可能短暫掛著已還的舊圖；重新顯示時會重載覆蓋。
- 持有 SpriteFrame 的複本（GachaFlow 裁切、舞台裁上半身）與原圖共用貼圖，靠同節點的借用撐著；若有我沒看到的地方把該 frame 轉貼到別的節點，原節點銷毀後會失效。
