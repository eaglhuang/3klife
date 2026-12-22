# 翻譯管理員 1222 第二批

## 併入內容
- 281 條四語（zh-TW／zh-CN／en／ja），只收開 PR 時已合併進 integration/v13 的申請檔：戰果、教官抽卡與圖鑑、學府、世界戰果與季末演出、城池卡大事、君主口吻句庫、生活小遊戲提示、命鏡載入畫面。
- `ui.onboarding.fate.action` 四語與 `OnboardingFlowController.ts` 備援字串改成不寫方位（原寫「右上」，實際在左上）。
- 用語：靈玉 en 用 Gems、教官用 Mentor（照既有多數用法），附檔譯文同步調整。
- `i18n-ja-same-as-zh-allowlist.json` 登記日文本來就同字的鍵。

## 未收（留第三批）
- 尚未合併：#5302、#5304、#5306、#5228。
- 本 PR 開立後才合併進 v13 的申請檔。

## 測試
- `tsc -p tsconfig.test.json`：0 錯。分片漂移與申請檢查通過。
- `npm run test:unit`：18860 過、3 失敗、4 略過。3 個是 v13 既有（api-bypass 棘輪、sync06 白名單兩項）。
- 寬度檢查：併入的譯文都在申請檔的上限內。未在畫面上實測。
