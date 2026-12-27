# 阿米登場條件（PROG-ami-appear-1228b）

## 規則與查詢
- `GameSession.hasMetAmi()`（core/managers/GameSession.ts）：`!isReworkSave() || clearedStageIds 含 yellow-turban-outskirts`。唯讀，不加存檔欄位。
- core/systems/AmiPresence.ts：`connectAmiPresence`（ServiceLoader 接上）、`isAmiAppeared()`、`hideUnmetAmi(text)`。未登場把「阿米／アミ／Ami」換成 `i18n.tr('ui.guide.unmet_name','幫手')`。
- 翻譯申請：i18n-requests/PROG-ami-appear-1228b.json。

## 盤點：已改
| 出現處 | 作法（函式／檔） |
|---|---|
| 所有語系字串（`{@ui.guide.name}`、`t('ui.guide.name')`、大街首訪提示、入學提示、學府高亮／導覽、阿米小結、life.marriage.host、ui.newbie.guide.*、代打、委任、轉蛋通知標題、年終／頒獎／抽籤／諸侯榜、敗戰小教學卡、結算版面 textKey） | `I18nSystem.t / tr` |
| `guideText` 的內建後備 | core/systems/GuideName.ts |
| 學府導覽框（資料檔 speaker／內文、頭像章）、`academyTextOf` 後備 | ui/core/AcademyFlowView.ts |
| 校園事件敘述（life-school-random-events.json 三件） | ui/core/AcademyEventPageModel.ts `textOf` |
| 任務詳情內容檔的委任說明 | ui/components/LobbyMissionDetailDialogComposite.ts `_resolveRuntimeState` |
| 停用原因後備、大廳任務提示常數 | HallDetailActionStates.ts `detailActionBlockedText`、HallMissionActionRouter.ts `planHallMissionAction` |
| 目前沒接畫面、順手擋住 | HeroWishes.ts `guideText／heroWishCopy`、AcademyWhimsyPaperView.ts、EnrollmentBeautyEvent.ts、LifeLocalResidents.ts `localResidentsAt`（街坊 npc_02 阿米不上街） |

## 只列、沒改
- 學府四類檔（AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout）：查無阿米來源。AcademyWideSessionLayout.ts:324-328 的 `guide` 是課程站提示（AcademySessionExtra.ts:258 `stage.hint`），不是阿米。
- assets/resources/ui-spec/layouts/hero-wish-pick-main.json:52 寫死「阿米：」（年度願望畫面目前沒有程式開啟；接線時要過 `hideUnmetAmi`）。
- 沒接線的資料：data/dialogue/lines-1210-teahouse.json、data/newbie/teahouse-opening.json、data/antigravity-1217/newbie-guide.json。接線時不走 i18n 的要過 `hideUnmetAmi`。
- 阿米名帖（AmiLetterBag*、AmiLetterBagGate、GachaFlowCoordinator.ts:416-430）：另一支做；Gate 目前一律回 null。

## 驗證
- tests/AmiAppear.test.ts 5 案；把 `hasMetAmi` 暫改成恆 true 會紅 1 案（已還原）。
- tsc -p tsconfig.test.json 0 錯。相關套件（學府流程／事件、敗戰小教學、第一年六少年／黃巾、委任、年度願望、i18n、生活圈）全過；沒跑全套、沒實機。

## 備註
- 英日語系的無名稱呼要等申請檔併入，之前顯示中文「幫手」。
- 敗戰小教學卡在黃巾打輸時仍會出（含免費重打券），只是署名為「幫手」。

> 可直接套 827d50469b。查詢：GameSession.hasMetAmi()（core/systems/AmiPresence.ts）。學府事件敘述 EnrollmentBeautyEvent.ts 的兩句「阿米：」未改（該檔屬共用規則指紋範圍，改了要升 RULE_VER）。
