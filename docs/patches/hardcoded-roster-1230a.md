# PROG-hardcoded-roster-1230a：名冊與武將詳情寫死中文改走鍵

基底 d8b852c13e，提交 97bd9884de。補丁：hardcoded-roster-1230a.patch。

## 改了什麼
- GeneralDetailFormatters：陣營、定位、狀態、地形、技能、戰法分類、技能來源、命紋、適性對照表的顯示字改走鍵（新增 fmtTr，取不到翻譯器時退回原中文）。
- 武將詳情子面板：技能（含整句摘要）、屬性（資質、良才美質）、血統（精力與插入/替換選擇）、總覽命紋狀態、適性、家族分支提示。
- GeneralDetailOverviewMapper：五維縮寫改用既有 ui.academy.ux.stat_short.*，運沿用前一批的 ui.general.overview.stat.luk。
- GeneralListComposite：欄頭、五維前綴、年齡、最強兵種、退役工具列文字改走鍵。
- 申請檔 PROG-hardcoded-roster-1230a.json（zhTW）與 .translations.json（zh-CN/en/ja），共 94 筆新鍵。

## 沒有改的與原因
- 文字與既有鍵相同者直接沿用既有鍵，不新增（如 玩家、敵方、平原、山地、沙漠、林地、水域、單挑、戰法、資質、武/統/魅/智/政、取消、下一位、最強兵種、幼年未開蒙、已開蒙、重傷）。
- GeneralDetailOverviewMapper 本地的「陣營未定／定位未定／狀態未定／未定／未公開／女」：程式用 includes() 比對做身份判斷，不能改顯示字。命紋字形表屬識別用，不改。
- GeneralListComposite 的 NPC 對話開發工具列（dev-only）與 _categoryLabel（開發選單）：非玩家可見。
- 已有鍵的檔案不動：GeneralDetailUxText、GeneralMentorLine、GeneralDetailOverviewChild、OfficerPermissionText、GeneralDetailModel、GeneralDetailScreen/InfoModel（僅分隔符）。
- 日誌（RecordChild、RecordComposite）不改。

## 測試
- 新測試 HardcodedRoster1230a：4/4 通過（申請檔中文在程式後備中原樣出現、鍵有被程式使用、佔位符三語一致、三語譯文與申請檔同鍵）。
- 相關既有測試（GeneralDetail*、GeneralList*、CharacterDs3*、SpiritMainCardHint、TalismanSlotView、I18nRequests、ucuf 等）與其他批次共 178 項通過（合併執行，0 失敗）。
- tsc -p tsconfig.test.json --noEmit：rc=0。
- node tools_node/i18n-requests-check.js：0 ERROR（278 WARN，全為既有鍵或待審申請重複提示）。
