# dc-61 出征編制「綜合統兵評價」（?commandRating=1，僅預覽版，預設關）

## 接在哪
- 出征編制頁（LobbySortieSetup.refreshCommandRating）。主將四維列右端讓出位置放小牌「統騎 SS」（四維列不是按鈕）。
- 點小牌開 kit/UiPopup：各兵種一排（工兵只在卡組有工兵虎符時出現），點兵種看加分、扣分原因（各最多三條）與搭配的虎符。
- 小牌兵種：彈窗點過的，其次卡組第一張虎符，再其次評價最高者。換虎符會清掉點選；換人、換虎符、換參謀官會重算。
- 敵將：敵將列第二行顯示「統兵 ？」。目前沒有打探紀錄，所以永遠是？，點了也沒反應。
- 武將頁適性那排：未做（要改版面，且裸評會和編制頁對不起來）。
- 檔案：core/systems/CommandRatingSource.ts、ui/components/CommandRatingPanel.ts、data/command-grade.provisional.json、tests/CommandRating.test.ts、i18n-requests/dc-61-*（zh-CN/en/ja；專案沒有 ko）。

## A 線換哪一檔
core/systems/CommandRatingSource.ts（rateCommand → { grade, reasons:{key,sign}[] }）。門檻檔要跟著重訂；新增原因鍵要在 Panel 的 COMMAND_REASON_ZH 與 i18n 補字（型別會擋漏）。

## 級距（暫定分數下限 UR500 SSS420 SS360 S310 A265 B230 C200 D175 E140）
generals.json 273 人 × 騎步盾弓槍水 = 1638 組，中性地形天氣、無參謀：
- 無虎符：A5 B69 C313 D495 E445 F311（最多約三成）
- SSR 3★：SSS5 SS92 S476 A437 B280 C201 D141 E6
- UR 5★：UR36 SSS351 SS544 S306 A241 B151 C9
- 沒帶虎符最高只到 A；S 以上要靠虎符。要讓名將裸評就有 S，得下修門檻。

## 公式上的取捨（未改公式）
- 精力不在公式，不影響、不列。副官要「原始糧草上限」，此頁沒有定義，未計入。英靈卡無資料。
- 兵種底值（騎兵移動 2、弓兵射程 2）會影響級距，但不列成原因。弓、水、工兵看智力（公式如此）。
- 轉生、虎符共鳴（持有卡 templateId＝主將）、虎符地利照公式計入。

## 驗證
CommandRating 12/12；I18nMissingKeys、UiSelfDrawGuard、ResourceBypassGuard、IterableSpreadGuard、出征相關 5 組全過。四支 check 皆 exit 0；tsc test 0 錯。全檔型別 357＝基底 357，TS2304/2552 為 0。

## 沒驗到
- 沒在瀏覽器或實機看畫面（版面只用版面檔座標與測試 stub 驗）。
- 開關開著時 refreshCommandRating 整段接線沒有測試（stub 的 PREVIEW 固定 false）；只有型別與元件測試。
- 直式有羈絆提示時，「統兵 ？」併在同一行，字會縮得很小（約 9px 級）。英文「Shield SSS」在小牌內可能折兩行。
- Cocos 匯入新 JSON、產生 .meta 未驗。

## 四題
有得選：有（換人、虎符、參謀，各兵種高低看得到）。有回應：有（小牌即時換字；未做跳級動畫與 ▲▼）。
接得上：弱（不影響戰後結算）。可調：門檻、能力出眾/偏弱線在資料檔。
