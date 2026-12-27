# PROG-wording-1229b 改了什麼

## 換鍵（主翻譯檔不動）
`assets/scripts/core/systems/FirstYearText.ts` 新增 `ALWAYS_KEY_ALIASES`（不分年份、不分存檔一律換鍵，先於第一年表查）。新鍵名＝原鍵加 `_v2`，中文後備寫在表裡；申請檔 `i18n-requests/PROG-wording-1229b.json`（zhTW）、`PROG-wording-1229b.translations.json`（en、ja、zh-CN）。共 25 個舊鍵：
- 歲末典禮群眾恭喜句 `ui.ceremony.crowd_oath_congrats.1`（「今天這碗湯一定要喝完！」）
- 六個秋冬季事件「賭一把」→「拚一把」：`ui.academy.flow.season.<ID>.a` 與 `ui.academy.season_event.<ID>.opt_1`（SE_AUTUMN_KITE、SE_AUTUMN_HARVEST_DUTY、SE_AUTUMN_CRAB_FEAST、SE_WINTER_SNOW_SHOVEL、SE_WINTER_FROZEN_INK、SE_WINTER_ICE_SLIDE）
- SE_GAMBLE_DICE_SUPPER 改比腕力：flow.season/season_event 的 `.title`、`.a`／`.opt_1`，以及 `ui.academy.event.desc.SE_GAMBLE_DICE_SUPPER`
- SE_GAMBLE_CRICKET_BET 改出賽助陣：flow.season/season_event 的 `.title`、`.a`／`.opt_1`、`.b`／`.opt_2`，以及 `ui.academy.event.desc.SE_GAMBLE_CRICKET_BET`

## 直接改（不換鍵）
- `assets/scripts/core/systems/FirstYearFlow.ts`：`child.talk.line1.dangjia` 後備改為「我也想跟當家的借錢買糖」
- `i18n-requests/first-year-dangjia-1228c.json` 與 `.translations.json`（zh-CN）同步

## 府內女官
- `assets/scripts/ui/core/DaughterRoutePopupController.ts`：路線字「後宮女官」→「府內女官」（內部 id 不變）
- `assets/resources/ui-spec/layouts/daughter-route-main.json`：按鈕字同步改（畫面上同一字）
- `tests/DaughterRouteFlow.test.ts`：斷言同步

## 其他資料與後備
- `assets/scripts/ui/core/AcademyEventView.ts`：兩則 desc 內建後備同步
- `assets/resources/data/academy-growth-rules.json`：六個「賭一把」label 改「拚一把」；另把骰子／蟋蟀兩事件的 title 與 label 改成新句（與新鍵一致，見下）
- `assets/resources/data/academy-achievements.json`：「賭一把」兩句 desc（zh-TW 依指示；zh-CN、en、ja 同步去掉賭的意思）
- `assets/resources/data/academy-run-recap.json`：trait.gambleAllWon 句（四語同步）

## 測試
- 新增 `tests/FirstYearWordingV2.test.ts`：換鍵表筆數與命名、中文後備與申請檔一致、不含「賭」、不分年份換鍵、t() 取得後備與佔位符
- `tests/AcademySeasonEventI18n.test.ts`：zh-TW 比對改用換鍵表的實際顯示字
- `tests/AcademyRunRecap.test.ts`：英文斷言改為新句的 "Took a bold shot"
- `tests/FirstYearEntrust.test.ts`：祖念／祖晴 line1 改為明寫新句（原本是「爹→當家的」機械替換，改字後不再成立）

## 未改（依指示或未找到）
- 主翻譯檔 `assets/resources/i18n/*.json` 舊鍵原文仍在（由 `_v2` 鍵覆蓋）
- 骰子／蟋蟀的結果句：以事件 id 查不到專屬結果句，未找到需回報的原句
- 成就名「賭贏一把」「賭神附體」、growth-rules 的 successPercent 數值、「賭坊」場景：未動
- GameSession.ts 無玩家可見的「後宮女官」，只有註解（3482 行），依指示未改
- 學府四類檔未改

**先不要疊**：隊長等總PM 回「賭一把」範圍。改寫句（拚一把、比腕力、拉你助陣、府內女官、成就與結算句）使用者尚未看過；en/ja/zh-CN 待譯管複核。

child.talk 兩句已移到 dangjia-typo-v65.patch，本支不再包含。
