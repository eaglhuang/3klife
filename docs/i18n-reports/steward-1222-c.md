# 翻譯管理員 1222 第三批

## 併入內容
- 115 條四語：生活圈 89 條（#5302）、大地圖 13 鍵（#5304）、小遊戲說明（#5306）、經濟與傳承（#5228）、每日玉等。
- PROG-2-12602／12620／12624／12643／12645 的鍵前面批次已併入，本批沒有新增。
- `world.citylist.stock`、`world.map.card.grainValue` 的 en 依申請備註使用 `{grain}`（`CityGarrison.ts` 兩個佔位符都會替換）。
- 日文同字清單登記本來就同字的鍵（精力、盟、和、掠、災、商、使、事等）。

## 建議上畫面抽驗
- 欄寬小，en／ja 有縮寫：`life.bond.close`（Exit）、略過（ja 省略，既有字串用スキップ）、`sameGender`（No Match）、`kin`（Is Kin）、候補名單季數 `{n}S`、多句街頭台詞省略了名字或細節。

## zh-TW 原文疑點（未改）
- `life.need.social`、`life.need.fun`：文字（名望、志向）和備註描述的需求（社交、娛樂）不一致，照文字翻。
- `lineage.dojo.candidates.row`：`{n}季` 是年齡、等待季數或季次不明。
- `life.play.ferry3.hint2`：「撞漩渦礁石一次平手，兩次翻船」語意偏簡。

## 測試
- `tsc -p tsconfig.test.json`：0 錯。分片漂移、申請檢查、編碼檢查通過。
- `npm run test:unit`：18994 過、3 失敗、4 略過。3 個是既有失敗（api-bypass 棘輪、sync06 白名單兩項），與本批改動的檔案無關。
