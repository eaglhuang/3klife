# hardcoded-pages-1229a

底提交 1c751e7f6d，成果 1b84a9837e（detached worktree，未切分支、未 push）。

## 改了什麼
- core/RecruitHallController.ts（招募）：提示、格子副標、按鈕、計數列、五維縮寫行，改用 `text` 依賴（ZhTr），未傳則退回繁中。RecruitFlow.ts 以 zhTrOf(host.lookup) 注入。
- core/RivalDiplomacyController.ts（外交）：結盟被擋文案、送禮／婉拒／出征結算、勢力按鈕、詳情三行、資源列，改走 `_tr`。
- components/general-detail/GeneralDetailOverviewChild.ts：核心五維縮寫（沿用既有 ui.academy.ux.stat_short.*，運用新鍵）、定位／氣質占位文字（沿用既有 roleSummary.pending／trait.pending）。
- components/general-detail/GeneralDetailBasicsChild.ts：壽命、精力標題，新鍵 *_title（既有 ui.general.basics.lifespan／vitality 的值是「天命值：」「精力：」，不能拿來當標題）。

## 申請檔
- i18n-requests/PROG-hardcoded-pages-1229a.json（zhTW，共 36 筆；其中 ui.general.basics.lifespan_title、vitality_title 與 ui.rival.squad_none 的 zhTW 與既有鍵同字，checker 僅 WARN，未改）
- i18n-requests/PROG-hardcoded-pages-1229a.translations.json（zh-CN／en／ja）
- maxWidth 依 zhTW 與三語寬度估算後＋2，未實機確認版面。

## 沒做（列為剩餘）
- general-detail/components/GeneralDetailFormatters.ts 的陣營、定位、地形、戰法名、因子標籤等對照表（需改呼叫端）
- components/general-detail/GeneralDetailSkillsChild.ts、StatsChild、SkillDefinitionCache 等
- core/RecruitHallController 的 lockedActionToast('招賢館', …) 名稱參數
- coreux/SettingsPage.ts 版本提示、coreux/MailboxModel.ts 的段落組字
- 信件、設定、編隊各 *Text.ts 已是查表式，本次未動

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit`：0 錯
- `node tools_node/i18n-requests-check.js`：exit 0，0 ERROR（WARN 皆為既有檔案，本次新檔的 WARN 是「與既有鍵同字」建議沿用，已處理到剩 ui.rival.squad_none、ui.general.basics.lifespan_title、vitality_title）
- `I18N_BASE_REF=origin/cloud/stack-1229-a npm run test:unit`：23783 過、5 紅、4 略過。5 紅皆為工作樹缺檔（ENOENT：lobby_hall_spring_bg_lite.jpg、npc_01_avatar.png、build-templates/hall-bleed/spring-top.jpg 等）與圖資料夾清單、tally_frame_white 缺檔，與本次文字改動無關，未修。
