# E 線交接（2026-12-29，給 E2）

## 進度
- 原型任務（E 信 ①～⑤）與之後隊長派的 dc 系列都已交付在 `cloud/E-proto`：原型在 docs/prototypes/cloud/、補丁在 docs/patches/、報告在 docs/reports/。
- 本文件之前的最後提交：af6539175c6fb45ea7874e6a4dbd80a23a42486b。
- 最後一件：十年驗收一鍵腳本＋r41（d07f168715aa4546014518d46d51eb732055b6a3）基準 **40/40 通過**，見 docs/reports/dc-84-accept-baseline.md。手上沒有未完成的工作。
- 補丁狀態與底：docs/handoff/E-patches.md。

## 十年驗收怎麼跑
```bash
git clone --filter=blob:none https://github.com/eaglhuang/3klife.git && cd 3klife
git fetch origin cloud/E-proto '+refs/heads/cloud/v66-*:refs/remotes/origin/cloud/v66-*'
git worktree add --detach ../wt <要驗的 SHA> && cd ../wt
npm ci
for p in dc-84-accept dc-85-accept-fix dc-86-accept-extra dc-88-accept-48; do git show origin/cloud/E-proto:docs/patches/$p.patch | git apply; done
sh tools_node/cloud-sim/accept.sh . ../acc-<SHA>
```
- 這一條指令跑 48 局，各 40 季。4 核估約 80～90 分鐘。
  - 主驗收 40 局：20 種子 × 開關全關／全開。
  - 加跑 8 局：外交打法 2、敵對來攻 2（交情壓成 -30）、公開版預設只開 cityTribute 4。
  - 總表「生效證據」欄：送禮次數、來攻／圍城次數、上繳季數；來攻、圍城、上繳為 0 算紅。加跑局和同種子主驗收內容完全相同也算紅。
- 任一段紅，結束碼就非 0。0 通過／1 有問題／2 缺結果；總表在輸出目錄 summary.md。
- 續跑：重下同一指令（已有 `<組態>-<種子>.json` 的跳過）。輸出目錄放在不會被清掉的地方。程式或腳本改過（含未提交）就要換輸出目錄整批重跑。
- 可調：JOBS、SEEDS、YEARS、CONFIGS="off on"、EXTRA="diplo map tribute"、EXTRA_SEEDS、WAR_REL、MAIN=0（只跑加跑）。開關清單在 accept.sh 檔頭；總表會列出「清單外的開關」。
- 只跑兩局（確認跑得動，4 核約 8 分）：`SEEDS=2 JOBS=2 EXTRA=' ' sh tools_node/cloud-sim/accept.sh . ../acc-try`。
- `npm ci --ignore-scripts` 也跑得動。不要連結別棵樹的 node_modules（CLAUDE.md 硬規則），各自 `npm ci`。
- 換機器或改過腳本後先自查會不會抓錯：先 `git show origin/cloud/E-proto:tools_node/cloud-sim/accept-mutants.py > tools_node/cloud-sim/accept-mutants.py`，再 `python3 -I tools_node/cloud-sim/accept-mutants.py fame`，跑 `SEEDS=2 CONFIGS=off EXTRA=' '` 應回 1，完成後 `git checkout -- assets`。
- 會被回收的機器：背景跑，另用前景指令每次等約 9 分鐘保活。

## 踩過的坑
- 紅字先分清是腳本替身缺口還是遊戲錯：`x.setPosition/getComponent/on is not a function`、「換季沒有前進」都曾是替身缺 isValid／方法。
- 大地圖開關資料檔預設開；主驗收的「全關」會用 setWorldTableOnForTest 關掉，所以全關不等於公開版預設。
- V66Switches 用樣板字串比網址，掃原始碼找 `?名稱=` 找不到；新增開關要補進 FLAG_LIST。
- 抽卡教官佇列由大廳消化；同名卡讀檔自動升星是規則內行為。
- 沒檢查到的：親自指揮無法模擬；可消耗物品的消失不查（只查坐騎）。
- 加速空間有限：TS 轉譯約占十年一局 4%；大頭在遊戲本身（名冊深拷、存檔蓋章比對）。
- 修補檔用 `git diff HEAD`（檔案已 add 時 `git diff` 會漏）；推完 fetch 回來比對雜湊。
- 寫遠端只用 GitHub MCP push_files（git push 會被代理擋）。
- 單支測試：`TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js <檔>`（多數檔匯出 create<名稱>Suite，要自己呼叫）。全案型別檢查基準：TS2304/2552 為 0。

## 不能碰
只寫 cloud/E-proto；不開 PR、不合併、不強推、不刪分支。不動 .atm、守門名單／基準檔、RuleVersion.ts、localserver／shared／nurture、worldCityOwners、GameSession 存檔組裝、_captureCity、life-city-kin.json、life-street-visitor-pool.json、AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout。存檔版本／結構、價格、核心戰鬥規則先問。不寫台詞；不加 .meta；新功能預設關。成年檢查不可放寬。

## 封存後會消失（都不需救）
- 未推提交：無。工作樹 wt-b 有 3 個暫存檔案（抽重複卡先入帳），r42 已有同功能與同名測試。
- scratchpad 未推補丁：他線／併版用的中間檔（a-*、c-ally、city-*、r13～r16 之間的差異、base）、舊版本（dc-09/11/12/15 本機舊稿、dc-54、gacha-free-pull-v66、mine、fields）、救回用的 wt58 三份與 verify4（內容 r42 已含）。
- 一次性改檔／量測腳本（*.py、*.sh、診斷用 *.test.ts）、e10／e11 原型的版型草稿、測試 log、截圖、本機報告草稿、推檔小工具。
