# r56 Y3S1 舊檔出戰鈕探測

- 樣本：`/home/user/cloud-sim-work/cs-tools/tools_node/cloud-sim/samples/88c3175289/Y3S1.json`（與 r56-acceptance 的 Y3S1 同一份）
- 探測腳本：`/home/user/cloud-sim-work/cs-tools/tools_node/cloud-sim/carryover-r71-y3s1.ts`（新檔，唯讀，不 save）
- 版本：r55 = 674c624c5；r56 = 535ec419d

## 判定來源

- 出戰鈕：`SortieSetupController.getView()` 內 `enabled.btnConfirmSortie = commander !== null`
- 阻擋理由欄位：`texts.sortieNotice`（即 `_notice`），進編制頁時為空；空位提示 `sortie.emptyHint`
- 編制頁本身只判「主將」；糧、兵源、卡數、季節不在此控制器的阻擋邏輯內（未找到對應判定）

## 結果

- r55：出戰鈕 false；原因＝主將為空。主將 `leadGeneralId = zhang-fei`，`checkSortieDeployable` 不合格，reasons `['low-vitality']`（體力低）。可派出戰名單：gan-ning、dong-zhuo。無 fixedCommander 退路。卡組為空（deck len 0）。
- r56：出戰鈕 false；原因同 r55（張飛體力低，名單 gan-ning、dong-zhuo，卡組空）。

## 判讀

兩版皆不能；原因相同（主將體力低，主將為空導致出戰鈕 false）。r56 未見弄壞。
