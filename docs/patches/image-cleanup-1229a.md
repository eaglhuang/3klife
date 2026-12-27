# image-cleanup-1229a（底 cloud/stack-1228-b e490c2534f）

套法（兩步）：

```sh
git apply --index docs/patches/image-cleanup-1229a.patch
git rm assets/bundles/vfx_core/prefabs/bossAnger/lightUp02.png{,.meta}
git rm -r assets/resources/life/mkt/{bookshop,clinic,tavern} assets/resources/life/mkt/{bookshop,clinic,tavern}.meta
```

| 項目 | 前 | 後 |
|---|---|---|
| lightUp02（兩張位元組相同） | bossAnger、levelUp 各一張 | 只留 levelUp；bossAnger 的兩個 .mtl 與 prefab 改指它 |
| 店家舊背景 3 張（檔案約 7.5MB） | 在 resources 裡、沒人引用，仍會打包 | 刪除（含空資料夾的 .meta） |

- 安裝包變小；執行時記憶體不變（舊背景本來就沒載）。
- 查法：路徑字串、UUID、樣板拼路徑。套完後全測 23697 過／5 紅（底上缺檔的那 5 個）、tsc 過；沒在編輯器開過。
- 沒做：縮 12 張 _battle 與 item_weapon_material（需編輯器重匯 .meta）；play 19 張、sapphire 9 張查無引用但剛交付，先問美術。詳見 docs/reports/images-1229a.md。
