# 坐騎第 3 步「配馬畫面」（?mount=1，基底 r33）
套用順序：`cloud/v66-r33`（824d55e312）→ D-quality `fields-base-r33-inc.patch` → `mount-1-2-r31.patch` → `mount-save-r33.patch` → `mount-screen-r33.patch`。
畫面：武將詳情「裝備」分頁多一條坐騎欄（直拿、橫拿）；自家可選馬／換馬／回廄，搶自家人的馬先確認；別人只看名字；沒圖只顯示名字。
選馬清單用 kit 彈窗，返回用右上角關閉鍵；馬圖走資源範圍借還；開關關著不建節點。
補漏：關著時離隊的人，再開讀檔比對名冊讓馬回廄；仍掛在開局持有人身上的分不出敵我，不動。
翻譯：`i18n-requests/mount-screen.json` 14 鍵（繁中後備）；沒改版號、基準檔、主翻譯檔；新 .ts 的 .meta 要由編輯器產生。
他組同檔：遠端 cloud／planning 分支查 `GeneralDetailScreen.ts`，未見尚未併入的改動。
驗證：tsc 0 錯；詳情／裝備／坐騎／I18n／自畫守門等 343 項全過；check-resource-bypass、check-api-bypass 通過。
沒目視：坐騎欄高度與字寬、橫拿矮畫面剩下的裝備捲動區、彈窗清單、馬圖實際顯示，都未在預覽或實機看過。
接手：取得馬的呼叫端尚未接，預覽版目前只有開局持有人的馬可看（馬廄是空的）。
