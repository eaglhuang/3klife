# stuck2 查證（唯讀為主，只點了推進一季一次）

結論：部分符合。彈窗確實排在大廳節點後面，但推進一季的提示不是派工單說的「請先看完畫面上的視窗」，而是「還有一張頓悟卡沒選」。推進被擋的成因未確認是同一個。

## 圖
- img/L2-stuck2-1.svg：點擊前（shots/1285-stuck2-before.png）。大廳畫面，無彈窗可見，任務條 第4／9步。
- img/L2-stuck2-2.svg：點推進一季後 300ms（shots/1289-stuck2-push1.png）。頂部出現提示「還有一張頓悟卡沒選」，季數沒前進，仍第4／9步。

## 場景樹（snap/stuck2-probe-pre.json、snap/stuck2-probe-post.json，前後一致）
- LobbyScene/Canvas/UiPopup:ami_bag：存在，active=true，是 Canvas 的第 27 個子節點（共 97 個），comps 含 cc.BlockInputEvents，bb 全螢幕 1920×1080。
- 全場唯一的 BlockInputEvents 在 active 節點上就是它。
- 同層（Canvas）第 27 之後、畫面上層、active 的節點（後者蓋前者）：
  - 28 __ui-backdrop（全螢幕，UIOpacity）
  - 29 LobbyMainHost
  - 30 CityHubHost（全螢幕，UIOpacity）
  - 31 LobbyHallHost（全螢幕，UIOpacity）
  - 32 StreetEntryButton
  - 92 BtnMindMailbox、94 TodayThreeHost、95 Year1GoalsHost（最上層，全螢幕容器，無 BlockInput）
- 其他彈窗：沒有其他 active 的 UiPopup。前 27 個子節點裡 active 的只有 Camera、SubLabel、Background、TreasuryStatusWidget、LordInteractionHost。

## 你要的判斷
- 彈窗排在大廳節點後面：是。ami_bag（索引27）低於 LobbyMainHost、CityHubHost、LobbyHallHost，被它們與 __ui-backdrop 蓋住，截圖看不到。
- 推進一季：點擊有效，但回的是「還有一張頓悟卡沒選」，不是「請先看完畫面上的視窗」。
- 前往（572,129）：本次沒點，只做了 probe，頂層命中 BtnY1Next。沒有驗證它是否沒反應。

## 存檔（snap/stuck2-save.json）
- 未能解出完整存檔。IndexedDB 3KLifeData 的 player.save 在 log 中可找到 20 筆（key 為 "player.save" 後接 "value"）。我的小型 V8 解碼器在第一筆 offset 約 445 遇到未支援的 tag，失敗。

## 重新整理
- driver 最後一次啟動於 2026-12-29 14:05:17Z（log 的 goto ... load done）。之後 log 沒有 goto、reset 或 page reload 操作。

## 其他
- 沒有改遊戲、沒有改倉庫、沒有推送。

## 主對話判讀
- 同一成因：錦囊佔住事件彈窗佇列 → 頓悟卡排在佇列後面出不來 → 「推進一季」先檢查頓悟，所以提示是「還有一張頓悟卡沒選」。（讀碼推得）
- 蓋住錦囊的 LobbyHallHost 等都在 v2 的底層清單內，v2 應可涵蓋；未實機驗。
