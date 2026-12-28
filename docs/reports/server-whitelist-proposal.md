# 伺服器白名單提案（v66 選填存檔欄位）— 只是提案，未部署、未改伺服器檔

基底：`a3dc1db14b`。目前 v64 白名單 `SERVER_SAVE_ROOTS`（`assets/scripts/core/systems/SyncServerRoots.ts`）不含下列四鍵；`SEND_UNKNOWN_ROOTS_TO_SERVER = false`，所以客端現在不送。伺服器升級後才可把開關改 true 或把四鍵加進白名單。

## 提案欄位

| 頂層鍵 | 型別 | 上限 | 備註 |
|---|---|---|---|
| `cityExtra` | object；鍵＝城 id，值＝城記錄 | 城 64 筆；城 id 符合 `^[a-z][a-z0-9_]{0,31}$` | 城 id 只出現一次 |
| `cityExtra.<城>.o` | object；鍵＝官職短碼（1 碼 0–9a–f），值＝武將 id 字串 | 全世界合計 200 筆；武將 id ≤40 字元 | 同一武將只能任一職（全世界唯一） |
| `cityExtra.<城>.g` | string，固定 20 字元，`[0-9a-z]` | 每項 0–300（十分之一點） | 全 0 不送 |
| `cityExtra.<城>.p` | `[int, int]`，各 0–1e12 | 只給玩家自己的城 | 金、糧 |
| `cityExtra.<城>.s` | int，1–99 | 同季打探次數 | |
| `livingInstructors` | string[] | 64 筆，去重；id ≤40 字元 | |
| `mounts` | `{id: string≤40, y: int 0–9999, h?: string≤40}[]` | 40 筆；同一匹 id 只一筆；同一武將只騎一匹 | `h` 沒配人就不送 |
| `prisonerFameClaimed` | string[] | 200 筆，去重；id ≤40 字元 | |

## 注意

- 上表上限與客端 `SAVE_EXTRA_LIMITS`（SaveExtraFields.ts）相同，客端寫出前已正規化，伺服器端應同樣驗證，超限截斷或拒收二擇一由伺服器決定（建議截斷，與客端一致）。
- 最壞情境（61 城、全有金糧、官職 200、名聲 200、活教官 64、id 19 字）整份 JSON 約 18.7 KB，見 `field-spec-final.md`。若伺服器有單欄或整包大小上限，須先確認；未確認前不建議升白名單。
- 伺服器端不需要 `intelBought`／`falseIntel`（已是 INTEL_SAVE_HELD_BACK_ROOTS，永不上送）。
