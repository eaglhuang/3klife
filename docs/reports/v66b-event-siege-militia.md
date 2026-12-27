# v66b（基底 468243c1b4，全部對它 git apply --check 過、可依序套）
- 1-event.patch：＝../out/evt/fix.patch，未改。
- 2-siege.patch：略過清單改 Set；pendingPlayerDefense／pendingLordDefense 收 skipped。按「先不理」後同一次出征會接著問第二家。
- 3-militia.patch：**內含前置**。canAnyPlayerDeployNow 不在基底，只在 origin/fix/end-turn-stuck-v65（76fc4ad72f、58975a950d），本檔＝兩支 commit＋鄉勇判斷與測試。
- 3-militia-delta.patch：只有鄉勇部分；已併該分支者用這支（不能直接套基底）。
- stub-loadany.patch：信箱原件，只改 tests/register-cc-test-stub.js，僅跑測試用。

## 驗證（I18N_BASE_REF=468243c1b4，皆含 stub）
| 樹 | 過 | 敗 | 略 |
|---|---|---|---|
| 基底 | 24042 | 5 | 4 |
| 只套 1 | 24045 | 5 | 4 |
| 1＋2＋3 | 24064 | 5 | 4 |
- 5 紅三者同名（圖檔重複、窄條大小、大廳小圖、陳伯阿米頭像、新框美術），都是基底既有。
- 紅轉綠：撤掉 2、3 的修正後新測試紅 3 條，套回 22/22 綠。1 的紅轉綠見 ../out/evt/report.md。
- tsconfig.test.json 0 錯；全 assets/scripts TS2304／TS2552＝0（其他型別錯 372，基底同為 372）。
- 基底第一次全測依指示中途停掉（改單行程），表中基底數字是之後單獨重跑。

## 沒把握
- 3：前置兩支 commit 不是我寫的，只跑過全測，沒逐行審；是否要併由你決定。
- 3：代打委任（非手牌）能否派鄉勇沒另查；判斷條件用 hasMilitiaCard（與手牌一致）。
- 2：LobbyScene 只有原始碼字串接線測試，未實機點過；「守城提示」與「出征前詢問」在基底是同一個視窗（_askLordDefense）。origin/pkg/1229-a 若另有提示呼叫端，併版時要一起帶 skipped（我沒查那邊）。
- 2：略過清單只活在大廳場景，重進大廳會再問（沿用原行為）。
