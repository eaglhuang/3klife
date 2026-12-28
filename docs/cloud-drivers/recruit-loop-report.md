# 招降→入隊→穿裝→出征走查（r22，4805deed1f）

中途收尾（等俘虜處置新版再接著走）。沒改任何程式，沒有補丁，型別檢查與測試都沒跑。

| 步驟 | 結果 | 位置 |
|---|---|---|
| 1 親自指揮打勝仗抓到人 | 通。走真的結算，抓到許褚 | `assets/scripts/battle/views/BattleUIBridge.ts:3087`、`:3176`；`assets/scripts/core/managers/GameSession.ts:6113` |
| 2 大牢入口 | 通。俘虜處置窗先跳出，選「關進監獄」後，內政出現「監獄 ●」，進得去 | `assets/scripts/ui/scenes/LobbyScene.ts:9064` |
| 3 勸降進名冊 | 通（監獄：探望→招降）。處置窗直接按「勸降」那條沒走到 | `GameSession.ts:6208` |
| 4 編進出征、穿裝備 | 只走一半。名冊有許褚、列在可出征名單、詳情頁開得起來；實際編進出征、穿裝沒走到 | |
| 5 穿裝後出征 | 沒走到 | |
| 6 重開讀回 | 沒走到 | |

已走到的步驟沒有發現斷點。
待確認（沒查原因，不算斷點）：許褚詳情頁寫「蜀漢 先鋒」、運氣「未知」，名冊列的陣營是「我軍」。

走法與替代手段（假引擎，不是真機）：
- 開關：`cc/env` 的 `PREVIEW` 改 true，`location.search` 設 `?personalSortie=1&gearDrop=1&prisonerGear=1`，再呼叫登入場景用的 `applyFirstYearEntry()`（`assets/scripts/ui/scenes/FirstYearEntry.ts:12`，少了它親自指揮不會出現）。
- 用 `creditOfficerExp` 升官職開太守府。
- 戰鬥雙方自動代打，打完直接呼叫 `BattleUIBridge._settleRosterBattle`；回大廳用重建大廳元件代替換場。
- 固定骰：`clanUuid='WALK_56'`、獎勵種子 7（會掉皮甲）；勸降用 `setRandomSource(() => 0)` 必定成功。
- 假引擎的 `cc.instantiate` 回傳原節點，監獄列只剩「贖金」鈕；走查裡改成真的複製後四顆都在。這是假件問題，不是遊戲問題。
