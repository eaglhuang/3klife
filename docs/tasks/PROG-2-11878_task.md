---
id: PROG-2-11878
title: Cocos MCP TCP port 可由環境變數覆寫，打包時關閉 bridge（避免 EADDRINUSE 6400）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T10:14:00+08:00
doc_id: doc_task_11878
---

# PROG-2-11878 Cocos MCP TCP port 可設定＋打包關閉 bridge

## 問題
- `extensions/cocosMCP/Editor/config/Config.ts` 把 `TCP_PORT` 寫死 6400。
- 編輯器開著時 port 已被佔用；`CocosCreator --build` 也會載入外掛，撞 EADDRINUSE 6400 導致打包失敗。

## 範圍
- `Config.ts`／新增 `resolveTcpBridgeSettings.ts`：環境變數 `COCOS_MCP_TCP_PORT` 未設 → 6400；數字 → 該 port；`off` 或 `--build` 命令列 → 不啟動 bridge；無效值 → 6400 + 一行 warning。
- `LogBridge.ts`：不啟動時直接 return；EADDRINUSE 只記一行 warning，不拋錯。
- `dist/` 同步重編。
- `tools_node/release-web-build.js`：CocosCreator 打包子程序加 `COCOS_MCP_TCP_PORT=off`。
- `tools_node/test-cocos-mcp-tcp-port.js`：涵蓋未設／數字／off／--build。

## 驗證
- `node tools_node/test-cocos-mcp-tcp-port.js` 全數通過。
- `tsc -p extensions/cocosMCP/tsconfig.json` 產出 dist。

## notes
- 狀態: done
- 變更: 見 PR。
