# 茶館泡茶小玩法（第一版）

底：v66-on-fe7aeec738-r4。開關預設關。只新增檔案；不加存檔欄位、不改數值、不寫武將台詞、沒有酒與賭。`feat/life-next-1224`（953d8b278）上沒看到有人在接。

## 交件
- 可點原型：`docs/prototypes/cloud/e12-tea.html`（單一檔、不連外；390×844、844×390 用 Playwright 點過全流程）。
- 補丁：`docs/patches/dc-28-tea-brewing.patch`
  - `core/systems/life/TeaBrewSession.ts`：選茶→停水溫→出茶→結算（判定全走既有 `TeaBrewing.ts`）。
  - `core/systems/life/TeaBrewFlag.ts`：只有預覽版 `?teaBrew=1` 打開。
  - `ui/life/TeaBrewWiring.ts`：當季次數記在現有 `lifeStreetDay`（鍵 `__tea_brew`）。
  - `ui/life/cocos/LifeTeaBrewPanel.ts`：直橫共用的置中面板，返回鍵右上。**沒在引擎裡跑過**，版面比原型簡單。
  - `tests/TeaBrewSession.test.ts`（4 個）、`tests/LifeTeaBrewPanel.test.ts`（掛載面板走完三步、連點不跳步）、`i18n-requests/tea-brewing-ui.json`。

## 還差一步：從茶館進入（要改既有檔，沒做）
```ts
if (teaBrewEnabled(PREVIEW, location.search)) openLifeTeaBrewPanel({ parent: this.node, w: this.w, h: this.h, port: {
    season: () => session.gameTime.totalSeasonsElapsed,
    lifeStreetDay: (s) => session.lifeStreetDay(s),
    recordLifeStreetVisit: (s, id, v, n) => session.recordLifeStreetVisit(s, id, v, n),
} });
```

## 請總PM 裁／補
1. `skillId: tea_brew` 不在生活技能目錄，茶館也沒有好感欄位：現在獎勵只顯示、不入帳。要入帳需指定技能與欄位。
2. 「第一次泡茶保底」沒有欄位可記：暫以「第 0 季第一杯」認定。提案選填欄 `teaBrewedOnce: boolean`（舊檔＝false；未加）。
3. 送禮／事件／採收的 8 種茶沒有庫存紀錄，先鎖著。
4. 一季可泡幾次沒有規格，目前不限（獎勵既然未入帳，暫無刷取問題；入帳前要定上限）。

10:47 更新：面板補連點防護（三顆鈕同位置）與適溫／最佳秒數提示；全套 24321 過、4 略過、bypass／selfdraw／tsc 0。
