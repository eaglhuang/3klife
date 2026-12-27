# 切成英文後仍是中文的地方（培育、商城、官職、日期）

底：`cloud/stack-1228-a` 04cf047988。方法：讀碼與掃描，**沒有在遊戲裡切成英文逐頁看過**。

## 三類
1. **沒重畫**：換語言現在是「記住後重新載入」，每個畫面都用新語言重建，這一類不會再發生。
2. **有鍵、主翻譯檔沒翻**：en 主檔與分檔的值裡**沒有任何中文**，四語鍵數一致。
3. **主翻譯檔沒有鍵**（英文畫面會顯示中文），分兩種：

### 3a. 程式有鍵與繁中備援，但主檔沒收
全專案約 280 個；培育、商城、官職、日期相關約 70 個，其中 60 個早已在 `i18n-requests/` 申請、等併入主檔；其餘 9 個已補進 `i18n-requests/lang-and-caravan-1228a.json`。
併入主檔是翻譯管理員的工作（本次沒動主檔）。

### 3b. 程式直接寫中文，沒有鍵（要改程式才翻得了，本次沒改）
| 區 | 檔案（`assets/scripts/`） | 例 |
|---|---|---|
| 培育 | `ui/core/NurtureFlowController.ts:90` 起（約 135 行含中文） | 武力、智力等五維名稱 |
| 培育 | `ui/core/NurtureHubModel.ts:44` 起 | 開獎・培育、學府、祠堂（經 `text()`，需確認鍵） |
| 培育 | `core/systems/nurture/AcademyTypes.ts`、`AcademyWhimsy` 等 | 事件名、學院資料文字 |
| 商城 | `ui/core/ShopMainController.ts:36` 起 | 精力 +50、名士占卜 ×1 |
| 商城 | `ui/core/ShopChooseController.ts:45` | 籤、學（道具圖示字） |
| 商城 | `ui/core/DestinyShopController.ts`、`AcademyKnowledgeShopView.ts` | 部分提示 |
| 官職 | `core/systems/OfficerDisplay.ts:17、41-46` | 鄉里義士…霸府重臣、官職經驗 |
| 日期 | `core/systems/GameClock.ts:56` | 第 N 年 N 季 |
| 日期 | `ui/core/GeneralJournalController.ts:52`、`core/managers/GameSession.ts:8506` | N年春 |
| 日期 | `ui/core/SeasonTexts.ts:26、37-40` | 晝／夜、四季標語 |
| 外交 | `core/systems/RivalProposals.ts:45-50` | 商隊、求盟整句（小卡內文） |

這張表是抽查的主要位置，不是完整清單。

## 「object null is not iterable」
**沒有找到根因，也沒重現。**程式裡原本沒有任何切語言的入口（只有進戰場的測試網址 `?battleLang=`），查過語系載入、各訂閱者、會回 null 的字串解析，沒有看到會丟這個錯的地方。
現在換語言不在遊戲中途切換，所以「切換當下」那條路不會走到；若是英文資料本身造成的，開遊戲仍可能出現。請附上出錯時的堆疊（或怎麼切的），就能定位。
萬一英文打不開：網址加 `?lang=zh-TW` 可換回來。

## 套補丁前要總PM點頭的一件事
語言偏好存在瀏覽器（`core/systems/LocalePref.ts`），`check-api-bypass` 會擋新的 localStorage 使用。守門名單我沒有改；要在 `tools_node/api-bypass-baseline.json` 的 `exemptions` 加一筆（比照直橫屏偏好）：
```json
{ "file": "core/systems/LocalePref.ts", "rules": ["local-storage"], "reason": "clientOwned：語言偏好，單一 key 3klife.locale" }
```
沒加之前全套會多 1 條紅（「目前的專案程式通過棘輪」）。
