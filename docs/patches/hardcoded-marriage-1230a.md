# PROG-hardcoded-marriage-1230a：結親寫死中文改走鍵

基底 d1056c940a，提交 264a8e4137。補丁：hardcoded-marriage-1230a.patch。

## 改了什麼
- MarriageProposal：結親行、禮物行（同盟與家族加成）、求親者行、接受方式等 builder 新增可選 tr 參數，預設 zhOnly；matchRumorLine 等其他模組不動。
- MarriageProposalPopupController：通知（接受／婉拒）、名門求親視窗的標題、稍後、關閉、空狀態、接受、探問與路線文字改走鍵，透過 deps.translate 取翻譯。
- 申請檔 PROG-hardcoded-marriage-1230a.json 與 .translations.json，共 20 筆新鍵。

## 沒有改的與原因
- 「關閉」「婉拒」「稍後」與既有鍵文字相同者沿用既有鍵。
- SPOUSE_FULL_TEXT 已是鍵（ui.marriage.spouse_full），不動。
- ui/life LifeMarriagePage、LifeBondsPanel（已有鍵）、WeddingGuestLayout、MarriageProposalLayout、MarriageProposalReflow、core/life/LifeMarriage：無需改或已鍵化。
- 角色台詞不改。

## 測試
- 新測試 HardcodedMarriage1230a：4/4 通過。
- MarriageProposal、ClanPerkDisplay（既有 marriageGiftLine 三參數中文斷言）、LordMarriageProposal、ProposalStatProbe、MarriageRelationTags、LifeMarriage 等於合併執行中通過。
- tsc -p tsconfig.test.json --noEmit：rc=0。
- node tools_node/i18n-requests-check.js：0 ERROR。

## 全套測試（三個提交之後，一次）
- I18N_BASE_REF=d8b852c13e npm run test:unit：23903 通過、4 跳過、5 失敗。
- 5 個失敗（GeneralArt、StreetResidentHeadArt、HallFullBleed、LayoutPlaceholderSize、TallyPanelUi 的美術資源檢查）在基底 d8b852c13e 上同樣失敗，與本批無關；未重跑通過。
