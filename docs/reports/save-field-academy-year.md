# 存檔新欄位：pendingAcademyYearSeasons（給 Duet 看）

用途：學府結業後要一季一季結算 4 次（過一年）；中途關掉遊戲，回來要能接著結算。

| 項目 | 內容 |
|---|---|
| 名稱 | `pendingAcademyYearSeasons`（存檔最上層） |
| 型別 | 整數，選填 |
| 範圍 | 1～4。其他值（非整數、負數、0、缺欄位）一律當 0；大於 4 夾成 4 |
| 寫入 | 結業的加點、買戰法全部定案後設 4（與那次存檔同一筆） |
| 遞減 | 每結完一季減 1，**與該季的結果同一筆存檔**，避免當掉後重複結算 |
| 清除 | 減到 0 就不寫這個欄位 |
| 讀檔 | 大於 0 就接著結算剩下的季數，結完才能做別的 |
| 舊檔 | 沒有欄位＝0，不補結算（以前結業的人不會多過一年） |
| 舊版程式讀到新檔 | 不認得的最上層欄位會原樣帶回（PlayerSaveService 的未知欄位保留），不解讀；玩家在舊版玩的季數不會扣它，回到新版仍會把剩下的結完 |
| 版本號 | 不升 SAVE_VERSION |

範例（結算完第 1 季後關掉遊戲）：
```json
{ "gameTime": { "...": "已是下一季" }, "pendingAcademyYearSeasons": 3 }
```

## 落點（照 Duet：新資料不塞舊區塊）
| 要登記的地方 | 做什麼 |
|---|---|
| 存檔最上層 | 自成一欄，不放進 `academy`／`nurture` |
| 自己一個分片 | `BSaveSlicer.ts` 的 `B_FIXED_SLICES` 加 `academy_year: ['pendingAcademyYearSeasons']`，`B_SLICE_OWNERSHIP` 加 `academy_year: 'mirror'` |
| 保留清單 | `PlayerSaveService.ts` 的 `KNOWN_SAVE_ROOTS`，並加型別、寫出、正規化 |
| 差異上傳白名單 | `server/schema/sync06-patch-whitelist.ts`（清單與型別兩處） |

分片程式伺服器也在用（server-cf），所以伺服器要跟著更新；舊伺服器收到不認得的分片會怎樣：未查。

要 Duet 看的兩點：
1. 舊版那一列：舊版玩過幾季後回新版，仍會補結算剩下的季數（多過幾季）。可接受嗎？若不可，需多存「寫入當下的季序」，欄位要改成物件。
2. 「與該季結果同一筆存檔」要靠換季流程配合（發薪那層目前會分次寫檔，是否真能同一筆，動工時要查證）。
