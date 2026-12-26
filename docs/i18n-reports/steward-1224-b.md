# 翻譯管理員 1224 PR2

## 併入內容
- 459 條四語：PROG-2-12775 328 條，其餘 131 條為 v13 當時已有的其他申請（學府手機版、心情事件、生活圈尋人／書信／主公等）。
- `life.throw.zone.tav` 改「酒樓茶館客棧」；`i18n-requests/PROG-2-12217.json` 該鍵的 zhTW 一併改，否則申請檢查報錯。
- 超寬的舊草稿（`*.translations.json`）以縮短後的譯文取代。

## zh-TW 原文疑點（未改）
- `life.why.act.keep_vigil.0`、`life.why.act.sleepless.1`：寫死「他」，對象可能是女性。
- `life.letters.btn.recall`：文字是「叫他回來」，備註寫「帶主公去找他」，請確認按鈕行為。
- `life.why.child.withParent.1`：「{name}帶著去」沒有主詞或去處。
- `ui.academy.mobile.scene.pol`：en 因寬度上限 3 用「Hall」。
- ja「精力」既有字串混用「活力」與「精力」。

## 仍有的寬度警告
- `PROG-2-12602.translations.json` 的心情事件舊草稿有 en／ja 超寬警告（非本批改動的鍵）。

## 測試
- `tsc -p tsconfig.test.json`：0 錯；分片漂移、申請檢查（0 錯）、編碼檢查通過。
- `npm run test:unit`：20198 過、0 失敗、4 略過。
