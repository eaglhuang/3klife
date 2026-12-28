# BOSS 挑戰券接線（1231）報告

結論：暫不交補丁。遊戲沒有 BOSS 挑戰入口（TournamentLocal.ts:11 註明需伺服器、未做），券沒有地方可扣；要先裁 BOSS 入口怎麼開。

**結論：部分完成。** 發券與顯示已接（預覽限定，預設關）；挑戰時扣券與不足說明未做，依規則停下。

## 停止點
- 沒有 BOSS 挑戰入口：`assets/scripts/core/systems/TournamentLocal.ts:11` 寫「BOSS 戰需伺服器，未做」。
- 面板唯一的「參戰」走 `TournamentLocal.ts:341–354`（競賽期、每日 5 次）。規格未寫參戰要券。
- 扣券接到參戰會擋住免費與付費參戰，規格沒寫要擋，故未接。

## 已做（僅 `?bossTickets=1` 預覽旗標下生效）
- `GameSession.grantBossTicketsToday`：同日冪等發 1 張，不自動存檔。
- `LobbyScene._mountTournament`：旗標開時才注入 `bossTickets` 依賴。
- `TournamentPanelController`：`bossTicketFlagged`、`bossTicketLine`，顯示張數、上限、暫不扣券。
- `tests/TournamentBossTicket.test.ts` 新增 2 案。無新資產檔，無 `.meta` 需求。

## 驗證
- `tsc -p tsconfig.test.json --noEmit`：0 錯。
- targeted 20/20 綠（TournamentBossTicket、TournamentPanelController、I18nMissingKeys、UiSelfDrawGuard）。
- 全套 `test:unit` 未跑：別的 `run-cli.ts` 仍在跑（pgrep 4 個），未另開。
- `（原試作補丁未交付：只發券不能用，等於再多一個沒用途的獎勵）` 已在 r13 基準 commit 上 `git apply --check` 通過。

## 自查四題
1. 有得選：否，無挑戰入口。
2. 有回應：預覽面板顯示券數與「暫不扣券」。
3. 接得上：發券接到面板；扣券未接。
4. 可調：每日 1 張在 `grantBossTicketsToday`；上限 `BOSS_TICKET_MAX_HOLD = 3`（暫定，`TournamentLocal.ts`）。

## 與指定不符
- 未建 `i18n-requests` 鍵（面板既有標籤寫死繁中，沿用）；數值未搬資料檔（沿用暫定常數）。未推送，未動遊戲分支。

需裁定：BOSS 挑戰入口要新開還是掛在參戰？扣券要不要擋參戰？規格需補寫。
