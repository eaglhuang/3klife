# ATM 提交身份檢查：唯讀查證（詳細）

讀的版本：AI-Atomic-Framework main `6c6f483`（2026-12-27）。只讀原始碼，沒有改、沒有推、沒有執行框架指令。
除標明「實測」外，都是讀碼推得。
下面路徑省略前綴 `packages/cli/src/commands/`。
限制：3klife 用的是打包好的 `atm.mjs`，版本是否相同沒核對；ATM 專家是在哪個倉庫的工作樹遇到的，信上沒寫。

## 一、「你是誰」依序讀哪裡

### A. `actor verify-git`
1. 身份代號：`--id` → `ATM_ACTOR_ID` → `AGENT_IDENTITY`。不讀 `ATM_COMMIT_ACTOR_ID`，也不讀倉庫預設身份檔（`actor.ts:370-376`、`actor-registry.ts:245-263`）。
2. 應該是誰：工作樹上的 `.atm/catalog/registry/actors.json`（`actor-registry.ts:61-86, 311-313`）。
3. 實際是誰：只跑 `git config --local --get user.name / user.email`（`actor.ts:106-107, 378-389`）。不讀工作樹設定、全域設定、`GIT_AUTHOR_*`。

### B. `git commit` 外殼指令
1. 身份代號：`--actor` → `ATM_ACTOR_ID` → `.atm/runtime/identity/default.json`（讀到這一層會直接拒絕，要求明講身份）→ `AGENT_IDENTITY`（`git-governance/implementation/commit-command.ts:49-61`、`identity-check-command.ts:414-439`）。
2. git 姓名與信箱，先找到的那層整組勝出（`identity-check-command.ts:441-479`、`git-config-port.ts:29-61`）：
   指令參數 → `ATM_GIT_NAME/EMAIL` → `.atm/runtime/identity/actors/<身份>.json` → `actors.json` → `default.json`（同一身份才算）→ `GIT_AUTHOR_NAME/EMAIL` → `git config --get`（工作樹 > 倉庫 > 全域）。
3. 提交時用上面的結果覆蓋 `GIT_AUTHOR_* / GIT_COMMITTER_*`（`commit-execution.ts:133-147`）。

### C. 提交關卡（pre-commit）
- 身份代號只認 `ATM_COMMIT_ACTOR_ID`（外殼指令自己帶）。直接 `git commit` 時沒有身份（`hook/pre-commit/support.ts:330`）。
- 實際作者：`GIT_AUTHOR_*` → `git config --local`（`support.ts:350-351, 374-375`）。
- 應該是誰：候選版本的登錄列優先；否則 `actors.json` → 身份執行期檔 → 預設檔 → git 設定（`support.ts:551-556`）。

### 工作樹設定為什麼沒生效
1. `verify-git` 與關卡讀的是 `--local`。實測（暫存倉庫、git 2.43、開了 `extensions.worktreeConfig`）：`--local` 回共用倉庫值，`--get` 才回工作樹值。
2. 外殼指令裡，身份執行期檔和 `actors.json` 排在 git 設定前面。
3. 更重要：`ATM_COMMIT_ACTOR_REGISTRY_UNSTAGED` 根本不看 git 設定，它看的是「這個身份在哪一版登錄檔裡、有沒有權把登錄檔帶進提交」。所以改 git 身份解不了。

## 二、錯誤碼的觸發條件

前提：`actors.json` 已被 git 追蹤，而且有還沒提交的改動（已暫存或未暫存）。

- 外殼指令：有改動，而且身份歸屬判定不通過（`commit-bundle-resolution.ts:78-81`、`commit-framework-branch.ts:43-46`）。
- 關卡：有改動，而且「身份歸屬」或「整批暫存檔的權限」任一不通過（`candidate-attribution.ts:185-198`）。

歸屬判定（`candidate-attribution.ts:38-76, 137-176`）要同時滿足：
- 進提交的那一版登錄列有身份代號、git 姓名、git 信箱三項。
- 要把 `actors.json` 放進提交，需有現行權限：同一身份的有效任務認領（認領檔案含 `actors.json`）加未過期的工作准入票與 lane；或框架暫時認領涵蓋它。
- 沒放進提交時，HEAD 裡的該身份列要和工作樹一模一樣（第 164 行）。新身份只在工作樹，一定不過。

**要暫存還是要提交？**
- 有上述權限：放進同一個提交即可。外殼指令加 `--auto-stage` 會直接用工作樹版本（第 156 行）。
- 沒有權限：必須已經在 HEAD，暫存沒有用。

### 第一次登錄新身份的正規順序

**路一（新身份自己帶上，一次提交）**
1. 先認領：任務卡範圍含 `.atm/catalog/registry/actors.json`；框架倉庫的無任務小改用 `framework-mode claim --files` 並列入它。
2. `actor register` 或 `identity set --name --kind`，`--git-name`、`--git-email` 兩項都給。
3. `node atm.mjs git commit --actor <身份> [--task <任務>] --auto-stage ...`。
   姓名信箱要和登錄列一致，否則改報作者不符（`commit-command.ts:120-130`）。

**路二（由有權的既有身份先提交登錄檔）**
已登錄且認領範圍含 `actors.json` 的身份先把它提交進去，新身份再做自己的工作。這也是錯誤訊息裡「authorized owner」的意思。

**會不會卡住自己？** 會，但不是死結。新增的那一列在工作樹上、本次提交又沒有權帶它（沒認領、認領沒含它、直接 `git commit`、或沒暫存也沒 `--auto-stage`），就會被擋。上面兩條路都能解。路一是照程式推得：現有測試涵蓋「改既有身份加自動暫存」（`candidate-attribution.test.ts:81`），沒看到「全新身份」的案例。未查：認領指令是否要求身份先登錄過。

**只是臨時小工、不想進登錄檔**：`identity set --actor <身份> --git-name ... --git-email ...`（不帶 `--name`、`--kind`），只寫本地執行期檔；要有有效認領（第 167-171 行）。前提是 `actors.json` 裡沒有這個身份，已經加的那一列要先拿掉（動不動由使用者決定）。執行期檔不進 git，每個工作樹各一份。

## 三、受管控的寫檔方式

| 名稱 | 用途 | 限制 |
|---|---|---|
| `next --claim`（任務認領） | 取得任務範圍的寫入權 | 範圍跟著任務卡 |
| `framework-mode claim --files` | 框架開發的暫時認領 | 給框架倉庫用；要列檔案 |
| `write-ticket acquire / check / record-touch` | 寫前查權、寫後記錄 | 不代寫內容；要任務與身份 |
| `quickfix claim --files` | 小修的輕量鎖 | 照程式看，給不了 `actors.json` 的提交權 |
| `actor register`、`identity set --name --kind`、`actor adopt` | 寫登錄檔 | 只寫身份資料；直接覆寫，沒有鎖（`actor-registry.ts:88-99`） |
| `broker ... steward apply` | 套用多代理合併好的修改 | 要寫入意圖與提案，小工具用太重 |

注意：`actor adopt` 與 `git prepare` 會寫 `git config --local`，在工作樹裡執行會改到所有工作樹共用的設定（`actor-registry.ts:396-399`）。

框架內部有原子寫檔函式（`core/src/broker/shared-compose-inbox-fs.ts:188-213` 等），看起來沒有做成給外部用的指令。所以**沒有**現成的「通用受管控寫檔」指令。

### 新增提案（使用者決定要不要做）
指令：`atm write apply --task --actor --file <目標> --content-file <內容> --expected-sha <原檔雜湊>`
- 先查寫入票與認領範圍；原檔雜湊不符就拒絕；用既有原子寫入；寫完自動 `record-touch`。
- 拒絕寫 `.atm/history/`、`.atm/runtime/`。
- 測試：範圍外拒絕、沒票拒絕、雜湊過期拒絕、中途失敗不留半截檔、受保護路徑拒絕。

## 四、算框架缺陷的地方與最小修法（使用者決定）

1. **錯誤碼與提示誤導。** 沒權限、資料不全、必須先提交，全叫 UNSTAGED。外殼指令建議跑 `identity show`，解不了問題。
   修法：各情況分代號，提示寫出上面兩條路。
   測試：每種情況各一；新身份有認領加 `--auto-stage` 可通過；沒認領時提示兩條路。
2. **工作樹身份讀法不一致。** `verify-git` 讀 `--local`，外殼指令最後一層讀實際生效值。
   修法：`verify-git` 加報實際生效值與來源層級；開了 `worktreeConfig` 時寫入改用 `--worktree`。是否讓關卡也認工作樹值，屬政策決定。
   測試：連結工作樹各一組。
3. **（順帶，未實測）** 外殼指令優先用身份執行期檔，關卡的後備路徑優先用 `actors.json`（第一節 B、C），兩者不同時可能報作者不符。建議統一順序並補測試。
