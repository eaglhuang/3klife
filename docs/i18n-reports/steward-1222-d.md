# 翻譯管理員 1222 第四批

## 併入內容
- 14 條四語：季末小報 5（PROG-2-12692）、結親不可原因 2（#5250）、戰場軍師 HUD 3、照料馬匹提示 1、生活圈按鈕 3（`life.figure.do`、`life.figure.talk`、`life.shop_roster.leave`）。
- 生活圈三個按鈕沒有申請檔；v13 程式已使用這些鍵，之前只有繁中備援字串。

## 留到下一批
- #5318 手機戰場 14 條（尚未合併）。
- 店內泡泡 6 條（`life-venue-bubble-1222.json` 尚未進 v13）。

## 測試
- `tsc -p tsconfig.test.json`：0 錯。分片漂移、申請檢查、編碼檢查通過。
- `npm run test:unit`：19074 過、3 失敗、4 略過。3 個失敗與本批改動的檔案無關：
  - api-bypass 棘輪：`core/managers/GameSession.ts`（protected-assign 24→25）、`ui/world/WorldMapEntry.ts`（local-storage 0→2）。
  - sync06 白名單兩項（`lifeWishClaimed`）。
