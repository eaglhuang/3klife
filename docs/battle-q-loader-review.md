# Q 載入器設計複審（battle-q-loader-review-r1）

基底：`grok/battle-q-integrate-r1` @ `b8fd3f65`。對照：bundle manifest（schema 1，真實 9 武將＋小兵／騎兵 `/workspace/qw/bundle2/bundle/manifest.json`，只讀）與 `SpineGeneralOverlay.ts`（只讀）。
總判：REVIEW。找到 1 個會讓單位沉地的座標錯誤（高）與數個中低問題，均已修並補測試（單元 23／23）；仍有 5 項需總PM 決定，且尚無 Cocos 實機驗證。

## 問題清單

| # | 嚴重度 | 問題 | 狀態 |
|---|---|---|---|
| 1 | 高 | `footOffset` 直接取 `anchors.foot`。真實值 `[330,1245]` 是 work.png 圖像座標（原點左上、y 向下），而 Q 骨架 root 就在腳底（skeleton header y=-10、root 無位移、hip y=+295）。戰場以 `node = 腳點 − footOffset×displayScale` 擺放，會把單位沉下約 1245×0.08≈100px 並偏 26px。接線分支（wire）直接用 `entry.footOffset ?? template.footOffset`，會踩到。 | 已修：`footOffset` 恆 (0,0)；新增 `imageToSpine` 與 `entry.gripSpine`（握點換算 `x−foot.x, foot.y−y`） |
| 2 | 中 | `mounted:true` 但骨架沒有馬（guan_yu、lu_bu：mount／ride 皆 null）。舊程式仍套 `mountedFactor`、光影標 mounted。 | 已修：新增 `rideable`（mounted 且有 mount 或 ride clip）；縮放與光影改用它；warning `mounted_flag_without_mount_clip` |
| 3 | 中 | `entry.resolvedClips` 只看 manifest 宣告，不看骨架真有的動畫；宣告了但骨架沒有就不會降級（戰場原本會用 `findAnimation` 檢查）。 | 已修：`QBundleLoader.resolveFor(entry, skeletonData)` 用 `findAnimation` 重解；接線端應改用它 |
| 4 | 中 | 同一路徑併發 `loadSkeleton` 會重複 `resources.load`（快取只在完成後寫）；失敗路徑每個單位出生都再打一次；快取沒持有引用（Cocos 可能釋放）；`init` 失敗後永遠 failed 無法重試；`configure` 不清狀態。 | 已修：pending 去重、失敗路徑記錄、`addRef`＋`clear()` 統一 `decRef`、世代號丟棄舊回呼、`init` 失敗可重試 |
| 5 | 中 | manifest 路徑欄位未過濾：`dir/skeleton/atlas` 可含 `..`、絕對路徑、URL、反斜線，違反「資源只靠設定引用」。 | 已修：`isSafeRelPath`，不安全當 null 並記 issue（→ `skeleton_missing` 回退） |
| 6 | 低 | 鏡像／背面 skin 沒有進 entry；戰場靠 `mirrorSkin: 'hand_mirror'` 設定。 | 已修：`entry.mirrorSkin`／`backSkin`（skins 內有才給名） |
| 7 | 低 | `slots` 的 `__proto__` 鍵會改原型；`qDisplayScale` 對 NaN／負的 `targetHeadPx`、`mountedFactor` 會產生 NaN／0。 | 已修 |
| 8 | 低 | 全部武將 `slots.shadow=null`（無 `*_cast` slot），乘法陰影無從接。 | 已修（只加 warning `shadow_slot_missing`；bindShadow 對 null 不訂閱，行為原本正確）；實際陰影需美術／匯出端補 |
| 9 | 低 | `mount` 欄位（manifest 有 `mount: null`）、`known_issues` 之外的未知欄位被忽略——符合容忍原則，無需改。 | 無需改 |

已確認沒問題：schema 非 1 拒絕且不丟例外、缺欄位補 null、重複 id 保留第一筆、無 id 略過、status=null 視為允許、DRAFT 預設不可用（`allowStatuses` 明確打開）、路徑結尾斜線處理、`walk→run×0.7→idle` 與 `death→hit 淡出` 降級、1H 公式 `head/one_h_px` 與 Spine y 向上一致。

## 未修／需總PM 決定

1. **DRAFT 能不能上戰場**：真實 manifest 目前 PASS=0、REVIEW 3（machao、ma_dai、小兵）、其餘 DRAFT（含 pang_de、guan_yu、lu_bu）。預設只放 PASS／REVIEW，等於只有 3 類能出現。建議保持預設，開發版用設定 `allowStatuses` 加 DRAFT。
2. **1H 基準 24px 與小兵**：Q 武將 1H＝298 為共用標準值（未逐武將量測），小兵／騎兵也標 298（manifest 自己註明「未量」）。目前 `24/298≈0.081`，舊武將 displayScale 0.22、兵 0.17–0.18，視覺大小差距需實機決定；小兵建議不走 1H 換算，沿用既有 displayScale。
3. **mount_seat 座標**：pang_de／guan_yu 的 `mount_seat=[505,345]` 是馬圖座標，騎兵的 `[-9.3,-8.3]` 又是另一種（Spine？），格式不一致，載入器不換算也不使用。要用需匯出端先統一。
4. **騎乘武將的人＋馬**：關羽、呂布 mounted=true 但沒有馬骨架（`mounts/horse_bay` 另行整合）。接線端目前只能當步兵，需決定整合馬骨架的方式。
5. **死亡降級**：骨架有 `fall`／`death_fall` 但 manifest 的小兵 `death=null`；建議匯出端把 `fall` 對到 death，省去淡出降級。淡出秒數仍待定。

## 給接線工作（wire）的建議

- 用 `entry.footOffset`（現為 0,0）即可，但請確認 wire 分支內沒有自行用 `anchors.foot`。
- 骨架載入後用 `QBundleLoader.resolveFor(entry, data)` 取 clip，而非 `entry.resolvedClips`。
- 鏡像 skin 用 `entry.mirrorSkin`，缺則 default＋負縮放；背面用 `entry.backSkin`。
- 騎乘判斷用 `entry.rideable`，不要用 `entry.mounted`。
- 場景結束呼叫 `QBundleLoader.shared.clear()` 釋放骨架引用。
- `sp.Skeleton.premultipliedAlpha=false` 是戰場全域設定；bundle 貼圖是否預乘需在實機確認（光暈／邊緣發黑）。
- `resources.load` 實機路徑（`q-bundle/generals/<id>/<id>`）、atlas 與貼圖是否被 Cocos 匯入成同一個 SkeletonData 仍需實機驗證。

## 驗證

- 單元：`QGeneralRegistry.test.ts` 14＋`QLoaderReview.test.ts` 9＝23／23；`QBundleLoader.ts` 以 cc 宣告檔 strict 型別檢查 0 錯誤（stub 含 addRef／decRef／getRuntimeData，非真 cc）。
- 未做：Cocos 編輯器實機、整套 `npm run test:unit`（sparse worktree 無 node_modules）。
