# T 線：測試站（第一個開的對話請做這條）

使用者的電腦 CPU 很滿，完整測試一次只能跑一個。你有自己的 CPU，所以請當全隊的測試站。先做「00-先讀我」的開通測試，再做下面的事。

## 固定工作
輪流檢查下列分支，**有新提交才跑**，跑 tsc 與 `npm run test:unit`：
- `test/stack-*` 最新那支（最優先，這是要發布的版本）
- `feat/ougi-text-full-1225`（戰場）、`feat/life-next-1224`（生活圈）
- `feat/d-fix-1225`（學府）、`feat/world-event-show-1225`（大地圖）
- `fix/outing-events36-wording-1225`（技能玩法）、`claude/epic-kowalevski-31add8`（UI 元件）

每次寄一封短信：分支、完整提交號、過幾項、紅幾項、紅的名稱、是不是這支新造成的（拿它與 test/stack-1225-g 的共同祖先再跑一次比對）。只跑、只回報，不改程式，不推分支。

## 空檔時
1. 把上面六支合到暫時分支試跑（只在你那邊，不推），提早告訴我哪些檔會衝突、合起來會紅什麼。
2. 沒有新提交時，接著做 D 線第 1、3 項。

已知正常的紅：I18nPermission 對 v13 比對會紅 1 項；SeasonParadeControls 2 項在含 4912c05cc3 之後會消失。
