# F 線交接（天下征戰及隊長派修）2026-12-29

## 進度
- 交件都在 `cloud/F-conquest`（只放 docs/patches、docs/cloud-drivers、docs/handoff）。本文件之前最後提交：`604172ec7b9b23fd61c12e49c1729fdad69b5a2b`（大廳升級提示卡）。
- 最新整合線：`cloud/v66-r41` = `d07f168715aa4546014518d46d51eb732055b6a3`（隊長併，含到提示卡，並補修「開新局沒清提示記錄」）。之後以它為底。
- 目前沒有進行中的工作。

## 補丁狀態（全部是增量，不是完整快照）
檔名尾碼 -rNN 就是底；完整 SHA：

| 底 | SHA | 代表補丁 | 狀態 |
|--|--|--|--|
|r13～r36|`git rev-parse origin/cloud/v66-rNN`（r36=`edeaea6abb885610b616d54c4ce7caedd9297078`）|裝備、坐騎、招募、歸屬等|隊長已疊入 r37 以前|
|r37|`e2b6ae75ec9cc95dc8a388f527179d3d054bd7aa`|mentor-seed、tally-retire、tally-equip-block|已併（r38 起）|
|r38|`235f2a6e0945465e5c1c9f7d3ca085025b39fc77`|diplo-letter 三份（依序 本體→ui→envoy）、city-fix-1|已併（r39、r40）|
|r39|`e47c5b75fc02412190731ffb5ea2eb5908f78a17`|city-fix-2、city-hold-1、city-hold-2|已併（r40、r41）|
|r40|`a05b1887e6baaa5225bde788275724e342ce89ca`|city-first-upgrade、city-upgrade-text、city-upgrade-card|已併 r41|

- 沒採用／未確認：`pm1050-7b-optional-r22`（選配，是否採用未確認）。更舊的 v66、1228b 系列補丁以隊長整合紀錄為準，我沒有逐份重驗。
- 預覽開關（網址參數，預設關）：gearDrop、prisonerGear、personalSortie、gearBind、gearLook、mount、rivalGrowth、fameUltimate、meritBadge、diploLetter、cityTribute（powFour 是 E 線）。

## 還沒做完／要注意（皆待裁，勿自行改）
- 城市升級：好處只有官職格與稱號；首升門檻 20，最懶玩法秋天剛好 20/20；中城最早第 3 年。升級卡與畫面沒有目視，也沒用假引擎走過。
- 拜帖：使者那份只在中籤季有使者上門才給（不順延，不加存檔欄位的限制）。
- 「我軍」與「蜀漢」用字、武器品級對照、EraRescue 未接、玩家舊赤兔／絕影裝備轉坐騎、監獄勸降可讀檔重骰（裁定維持）。
- 裝備清單第一批只做過比對、未接。
- 基準上原有的紅：I18nPermission、I18n 分片政策；SeasonInterrupt 有 2 案只在整批跑時紅、單跑會過。

## 測試（照抄可跑，在倉庫根目錄，先套好補丁）
```
npm ci
npx tsc -p tsconfig.test.json --noEmit
# 全套
npm run test:unit
# 只跑指定套件
cat > tests/zz-run.ts <<'EOF'
import { TestRunner } from './TestRunner';
(async () => {
  const r = new TestRunner();
  for (const n of ['I18nMissingKeys','UiSelfDrawGuard']) {
    const m = require(`./${n}.test`);
    for (const k of Object.keys(m)) if (/^create.*Suite$/.test(k)) r.register(m[k]());
  }
  console.log(JSON.stringify(await r.runAll()).slice(0, 2000)); process.exit(0);
})();
EOF
npx ts-node -T -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -P tsconfig.test.json tests/zz-run.ts
rm tests/zz-run.ts
node tools_node/check-resource-bypass.js
node tools_node/check-api-bypass.js
```
假引擎畫面走查工具：docs/cloud-drivers/build-walk.py 與 walk-*.js（路徑是舊機器的，用前先看檔頭改）。

## 踩過的坑
- git push 被代理擋：只用 GitHub MCP push_files，推完 fetch 回來 cmp（手打內容偶爾錯一字）。
- 主 clone 是 partial clone：設 `GIT_CONFIG_PARAMETERS="'gc.auto=0'"`，不要用 `git log -S`。
- `git format-patch` 的訊息可能帶署名行含模型名稱，推之前要拿掉。
- 把預覽預設打開會撞到假設「預設關」的舊斷言。
- origin 的 feat/planning 分支也在改 GameSession、LobbyScene、LobbyEventModals，併時可能撞行。

## 不能碰
存檔欄位與 SAVE_VERSION（已准的只有 kaimengDeferredSince、mounts、prisonerFameClaimed）、價格付費、RuleVersion.ts、主翻譯檔（新字走 i18n-requests）、戰鬥現有規則、武將台詞、api-bypass-baseline.json（要 PM 同意）、不自產 .meta、學府四類檔只讀；本機在改的 BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle、培育院院子銜接、大街換季底圖、tools_node astc。玩家看得到的字不可出現「AI」；未成年內容不可有戀愛、婚姻、飲酒。停戰／駐守已停。

## 封存會消失的東西（清點）
沒推，留給使用者決定：
- `conquest-truce-garrison-v66-r5.patch`（5524 位元組）：停戰／駐守草稿，先前推送被擋；同內容另有 CityTruceGarrison.ts（2937）與其測試（2028）。

沒推，判斷可丟（被後來版本取代或只是中間產物）：
- `youth-visit-unapproved-draft.patch`（23487）：少年主動來訪加交情的未核准草稿；核准的小修另在 year2-youth-visit-fix-r13。
- `war-warning-wip-1228a.patch`（26485）、`wiring-wt.patch`／`wt1228-backup.diff`（47541）、`lord-world-rules-1228a.patch`（73786，已拆三份推上）等中間版補丁與 diff、log、一次性腳本、模擬紀錄。
- 本機 3klife 的兩個 wip 提交與一個 stash（少數檔的舊中間版）；暫存工作樹 tg（套用後的整合狀態，28 檔與各遠端分支末端不同，未逐檔比對內容）。
- spec.md、ruling.md、chron.md（存檔格式舊稿、讀來的裁決副本、模擬編年）。
- 本對話的逐字紀錄。

已補推：docs/handoff/F-notes/ 三份筆記。
