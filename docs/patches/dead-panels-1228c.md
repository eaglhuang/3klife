# dead-panels-1228c（下一版；底 cloud/stack-1228-b e490c2534f）

套法（兩步都要，順序不拘）：

```sh
git apply --index docs/patches/dead-panels-1228c.patch
git rm assets/resources/icons/{archer,cavalry,infantry,pikeman,shield}.png{,.meta}
```

- 補丁刪 `ui/components/DeployPanel.ts`、`GeneralPortraitPanel.ts` 與兩個 `.meta`，並拿掉 `ComponentDestroyedAfterAwait` 裡測舊面板的那一條。
- 五張兵種圖（共約 8.3MB）只有 `DeployPanel` 會載；不放進補丁，免得公開倉庫多存一份圖。
- 刪前查過：場景、預製件沒有兩個元件的 UUID；程式、資料、版面設定沒有引用這五張圖。`GeneralPortraitPanel` 沒有專用圖。
- 保留：`UIID.DeployPanel`、`ui-spec` 的 `deploy-panel-*`（現行 `DeployComposite` 在用）、場景節點名 `DeployPanelHost`。
- 沒改、仍有舊檔名的清單：`tools_node/*-baseline.json`、`atomic_workbench/capsules/main/capsule.manifest.json`（不影響測試）。
- 測試：與詳情皮膚補丁一起套在底上全跑（數字見回報）；tsc 過。假引擎，沒在真 Cocos 開過。
