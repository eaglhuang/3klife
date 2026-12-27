# resume-stuck-v65.patch（底 afb3bd1a95）

## 結算沒回來
- 返回／再戰：結算還沒回來就一直停在「記下戰果」，不放行；寫檔失敗（結算已完）才照舊第二次放行。
- 任何場景切換（`SceneManager.switchScene`）在結算未完時不放行。
- 超過 20 秒蓋一層沒有按鈕的提示「戰果還沒記好，請重新開啟遊戲…」；後來回來就自動收掉。大廳的免開盤結算也套用。
- 新鍵 `ui.battle_resume.stuck`（i18n-requests/v65-resume-stuck.json），保底中文。
- 開新局清掉上一局未完的壓制。

## 哪些 await 可能不回來
`_recordBattle` 內：先前結果補寫、_claimMilestoneNotes、_claimQuickResolveWrits、_claimFirstBattleTickets、最後寫檔。
都走領獎命令或存檔介面（排隊執行、寫本機儲存；同步模式走網路），**無法證明一定回來**，所以靠上面的保險。

## 打贏新關＋寫檔失敗（D）
寫成之前不比指紋、不丟暫存、也不讓開新戰蓋掉它。關頁重開時磁碟是打之前的存檔，指紋相符可接回。
測了：新關、新虎符、虎符收走、裝備變動、主將位置換人（用改記憶體模擬，不是整場實打）。

## 順手
- `_backRefused` 每場結算窗歸零。
- 盟軍場次編號加時間尾碼（歷史滿 12 筆後舊編號會撞，去重誤殺下一場）。

## 新檔
`assets/scripts/ui/components/BattleStuckNotice.ts`（無 .meta，需引擎產生）、`i18n-requests/v65-resume-stuck.json`。

## 沒驗
引擎、瀏覽器、真機；提示窗實際蓋住的範圍沒看過畫面。
