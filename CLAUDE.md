<!-- doc_id: doc_ai_0030 -->
# 3KLife — Claude Code Project Config

## 必經入口

先讀 [docs/agent-identity-map.md](docs/agent-identity-map.md)，用其中規則設定 `AGENT_IDENTITY` 與 git 身份，再執行後續 Pre-flight。

## ⛔ 硬規則 #0：接任務卡前必須先上鎖（不可省略）

**在動手執行任何任務卡之前，以下三步是硬前置，缺一不可：**

```bash
# Step 1: 確認無衝突
node tools_node/task-lock.js check <task-id>

# Step 2: 上鎖
node tools_node/task-lock.js lock <task-id> ClaudeCode_<model-name>

# Step 3: 更新任務卡 frontmatter（必須 commit 進去）
# status: in-progress
# started_at: <RFC3339 timestamp>
# started_by_agent: ClaudeCode_<model-name>
```

> ⚠️ **違反此規則視為無效操作**：即使工作已完成，若未先上鎖，任務卡視同未正式接手。
> 多個 Agent 同時運作時，未上鎖會造成衝突與重工。
> 完整規則見 `docs/agent-briefs/Readme.md (doc_ai_0023)` §鎖卡流程。

---

> **例外**：純美術交付（PR 只含圖片與 Cocos 自動產生的 `.meta`）免 `atm next`／claim／reserve／上鎖；條件與留痕要求以 `AGENTS.md`「純美術交付豁免」一節為準。

## Pre-flight（每次入場必做）

1. **讀 `docs/keep.summary.md (doc_index_0012)`**（Agent 共識摘要）
2. **執行計算型健康掃描**：
   ```bash
   node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop
   ```
3. **接任務卡前執行上鎖流程**（見硬規則 #0）

---

## Post-flight（收工前必做）

1. 執行完整閘門驗證：
   ```bash
   node tools_node/compute-gate.js --profile standard --agent-feedback
   ```
2. **測試型別檢查**：有改測試或 `tests/cc.mock.ts` 時，跑 `npx tsc -p tsconfig.test.json --noEmit`，錯誤數必須為 0（基準已降為 0，見 tools_node/test-tsc-baseline.json）。
   - 測試裡造武將物件（缺欄位的字面量）一律寫 `as unknown as GeneralConfig`（或對應型別），不要直接 `as GeneralConfig`，否則會報 TS2352。
3. **解鎖任務卡**：
   ```bash
   node tools_node/task-lock.js unlock <task-id> ClaudeCode_<model-name>
   ```
4. 更新任務卡 `status: done` 並補寫 `notes`

---

## 完整協作規範

- 協作協議：`.github/instructions/agent-collaboration.instructions.md (doc_ai_0009)`
- 任務卡規則：`docs/agent-briefs/Readme.md (doc_ai_0023)`
- Agent 手冊：`docs/agent-briefs/agent1-instructions.md (doc_ai_0019)`

## 工作樹套件規則（PROG-2-9100，硬規則）

- **禁止**在任何工作樹（Codex、Claude、手動 `git worktree add`）用 junction／symlink 把 `node_modules` 或 `extensions/cocos-mcp-server/node_modules` 連到主目錄。
- 原因：工作樹被自動清理（Codex app 清工作樹、封存 Claude session、`git worktree remove --force`、`Remove-Item -Recurse`）時會穿透連結，把主目錄套件整個清空；2026-11-16 主目錄與 Cocos MCP 外掛套件因此被清空，編輯器 MCP 外掛無法載入。
- 工作樹需要套件時，在工作樹內執行 `npm ci --prefer-offline`。
- 檢查：`node tools_node/check-worktree-links.js`（發現連結會 exit 1）。拆除既有連結只能單獨執行 PowerShell `(Get-Item -LiteralPath <連結>).Delete()`，確認 `Test-Path` 為 False 後才可移除工作樹。
- 主目錄套件被清空時：主目錄與 `extensions/cocos-mcp-server` 各跑一次 `npm ci`，再請使用者重啟 Cocos 編輯器外掛。
