# dc-49 修復：媒人「立即相看」按了沒反應（直接修，沒有開關）

底：r13＋dc-43～46b＋dc-48，套 `docs/patches/dc-49-matchmaker-dialog.patch`。

## 原因
`LobbyScene._openMatchmakerDialog` 只建立 Presenter，沒有任何畫面。全庫也沒有可重用的結親面板（`enrollMatchmaker` 只是本機 API 命令）。

## 做了什麼
- 新增 `ui/family/MatchmakerDialog.ts`（ui/kit 彈窗）：現行 3 位候選、聘禮、銀兩、剩餘次數、稍後再議；銀兩不足時說明並給「前往籌措銀兩」。人數、價格、規則不變。
- 開窗時用當下狀態（通知排隊期間可能已變）；家主未成年走既有 `_householdNoticeText`。
- 候選帶年齡，未滿 18 或年齡不明不列；入府端原本也擋。
- 納入改走 `spouseHost.enrollMatchmaker`：原本直接呼叫的路不會存檔。
- 連按只扣一次；不論成敗都關窗。

## 四題
有得選：三選一或改天。有回應：成親、銀兩不足、眷屬已滿都有提示。接得上：銀兩→眷屬→子嗣。可調：價格與每年次數在 family-config。

## 驗證
`tests/MatchmakerDialog.test.ts` 用真的大廳方法從「立即相看」走到扣款（大廳物件是測試替身組的，不是整個場景）。拿掉 LobbyScene 修改時 3 條紅 2 條，套回後全過。
聚焦：MatchmakerDialog 3/0、MatchmakerFlow 6/0、四支守門過；check-resource-bypass、check-api-bypass exit 0；tsc 0。整套依指示由隊長跑。
沒看引擎畫面。
