# 缺四語的鍵（origin/cloud/stack-1229-a，commit be7d493366）

- 總數：1（(a) 主檔缺語且 requests 未申請：0；(b) tr() 字面鍵未定義於主檔/分檔與 requests：1）
- 語系：zh-TW、zh-CN、en、ja；「存在」含主檔與 parts/index.json 所列分檔（主檔優先）。
- requests 申請判定：zh-TW 看 request 條目的 zhTW；en/zh-CN/ja 看 *.translations.json 的對應語系。

- 略過的動態/佔位字面（非完整鍵）：ui.stat., world.frontier.<id>, world.nation.<id>

## 分組表（前綴＝鍵前兩段）

| 前綴 | (a) 缺語 | (b) 未定義 | 合計 |
|---|---:|---:|---:|
| life.cooking | 0 | 1 | 1 |

## 鍵清單

```
[b] life.cooking.howto.goal	未定義於主檔/分檔/requests	來源: assets/scripts/ui/life/cocos/LifeCookingShopPanel.ts
```
