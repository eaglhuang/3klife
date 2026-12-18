<!-- doc_id: doc_ai_0030 -->
# 3KLife — Claude Code 專案設定

## 入口
讀 [docs/agent-identity-map.md](docs/agent-identity-map.md)，依規則設定 `AGENT_IDENTITY` 與 git 身份。

## 硬規則 #0：接任務卡前先上鎖
```bash
node tools_node/task-lock.js check <task-id>
node tools_node/task-lock.js lock <task-id> ClaudeCode_<model-name>
# frontmatter（須 commit）：status: in-progress / started_at: <RFC3339> / started_by_agent: ClaudeCode_<model-name>
```
詳見 `docs/agent-briefs/Readme.md (doc_ai_0023)`；純美術交付免上鎖，見 `AGENTS.md`「純美術交付豁免」。

## Pre-flight
1. 讀 `docs/keep.summary.md (doc_index_0012)`。
2. `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`
3. 接卡前完成上鎖。

## Post-flight
1. `node tools_node/compute-gate.js --profile standard --agent-feedback`
2. 改測試或 `tests/cc.mock.ts` 時跑 `npx tsc -p tsconfig.test.json --noEmit`，錯誤數須為 0（基準見 tools_node/test-tsc-baseline.json）。缺欄位武將字面量寫 `as unknown as GeneralConfig`，勿用 `as GeneralConfig`（TS2352）。
3. 解鎖：`node tools_node/task-lock.js unlock <task-id> ClaudeCode_<model-name>`
4. 任務卡 `status: done` 並補 `notes`。

## 協作規範
見 `.github/instructions/agent-collaboration.instructions.md (doc_ai_0009)`、`docs/agent-briefs/Readme.md (doc_ai_0023)`、`docs/agent-briefs/agent1-instructions.md (doc_ai_0019)`。

## 工作樹套件規則（PROG-2-9100，硬規則）
- 禁止任何工作樹（Codex、Claude、手動 `git worktree add`）用 junction／symlink 把 `node_modules` 或 `extensions/cocos-mcp-server/node_modules` 連到主目錄。
- 工作樹需套件：在內執行 `npm ci --prefer-offline`。
- 檢查：`node tools_node/check-worktree-links.js`。拆連結只能單獨執行 PowerShell `(Get-Item -LiteralPath <連結>).Delete()`，`Test-Path` 為 False 後才可移除工作樹。
- 主目錄套件被清空：主目錄與 `extensions/cocos-mcp-server` 各跑一次 `npm ci`，再請使用者重啟 Cocos 編輯器外掛。
