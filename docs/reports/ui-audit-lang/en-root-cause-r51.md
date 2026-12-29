# 英文版（?lang=en）仍顯示中文：根因（r51，基底 b7e8e6c1d）

## 根因
版面 json 的 label 有兩種寫法：
- 有 `textKey`：執行時查 `i18n[textKey]`，有譯文就用譯文。
- 只有 `text`（中文原文）：直接顯示中文，不查翻譯。

解析程式 `assets/scripts/ui/core/UILabelText.ts:14-24`（`resolveLabelText`）只看 `textKey`。
沒有 `textKey` 的節點，無論 en 字典裡有沒有對應譯文，一律顯示 `text`。
沒有其他依中文原文反查鍵名的機制。

## 全量掃描（以 zh-TW 反查 en 有譯文的鍵）
- 版面 label 共 3307 筆，有 textKey 294 筆，無 textKey 3013 筆。
- 無 textKey 且 zh-TW 原文能反查到「en 譯文不同於原文」的鍵：473 筆（178 個不同中文字串）。
- 其中 103 筆反查到多個候選鍵且譯文不一致，需人工選鍵。
- lobby-hall-screen.json 有 11 筆（含 gold／silver 等資源字、武將名）。

## 三樣本
| 樣本 | json（檔:行） | 有 textKey？ | 解析程式 | 鍵名（en 值） | 結果 |
|---|---|---|---|---|---|
| 推進一季 | lobby-hall-screen.json:981-982（node LobbyHallScreen_span_5） | 無 | UILabelText.ts:14-24 | 候選 todayThree.task.advance_season（Advance one season）、lobby.season.hud.advance（Advance） | 未查鍵，顯示中文 |
| 商城 | lobby-hall-screen.json:861-866（node LobbyHallScreen_span_66） | 無 | 同上 | 候選 ui.lobby.shop（Shop）、ui.hub.nurture.dock_shop（Shop） | 未查鍵，顯示中文 |
| 培育 | lobby-hall-screen.json:883-888（node LobbyHallScreen_span_65） | 無 | 同上 | 候選 lobby.city.cat.nurture（Nurture）、ui.hub.nurture.dock_nurture（Nurture） | 未查鍵，顯示中文 |

對照：「任務」（LobbyHallScreen_span_64，lobby-hall-screen.json:910）帶 `"textKey": "ui.hall.btn.missions"`，所以翻成 Missions。
「武將」同理帶 `ui.hall.btn.generals`，翻成 Generals。
「商城」「培育」「推進一季」沒有 textKey，所以不翻。
同一列混合的原因就在這裡：是否有 textKey 逐節點決定，不是整列或整檔決定。

## 真畫面（headless Chrome，?lang=en，127.0.0.1:8765）
- 畫面為 Cocos canvas，DOM 無文字，改由 cc 場景節點讀取 label.string（以節點名定位）。
- 進入大廳後，LobbyHallScreen 的三處節點 label.string 實際為：「商城」「培育」「推進一季」；「Missions」「Generals」為英文。
- 採集時 LobbyHallScreen 節點 activeInHierarchy=false（大廳主畫面未顯示），所以截圖沒有拍到這三處。
- 因此「畫面截圖」部分未完成；文字證據以節點 label.string 為準。
- 臨時截圖：/home/user/cloud-sim-work/r56-wt-t 已刪，截圖在 /tmp/claude-0/s/860231041128/scratchpad/lw/（probe3.png、full-en.png），非交付物。

## 結論：屬 (b) 逐檔補鍵
理由：根因是「版面節點沒寫 textKey」，不是單一程式錯。
反查中文原文找鍵，會遇到 103 筆多候選不一致的情況，不能安全地一處修完。
本次不改程式、不改版面檔、不改 i18n。

## 建議（lobby-hall-screen.json，11 筆）
| 檔:行 | 節點 | 中文 | 建議鍵 | 英文 |
|---|---|---|---|---|
| lobby-hall-screen.json:186 | LobbyHallScreen_b_1 | 金 | ui.resource.gold | Gold |
| lobby-hall-screen.json:218 | LobbyHallScreen_silver_name | 銀兩 | ui.resource.silver | Silver |
| lobby-hall-screen.json:281 | LobbyHallScreen_b_3 | 糧 | battle.glyph.food（F）或 dev.res.food（Food）需人工選 | F／Food |
| lobby-hall-screen.json:313 | LobbyHallScreen_b_4 | 兵 | battle.glyph.troops（T）或 dev.res.troops（Troops）需人工選 | T／Troops |
| lobby-hall-screen.json:386 | LobbyHallScreen_span_32 | 關羽 | life.duel.name.guanyu | Guan Yu |
| lobby-hall-screen.json:460 | LobbyHallScreen_span_35 | 劉備 | life.street.name.liu_bei | Liu Bei |
| lobby-hall-screen.json:534 | LobbyHallScreen_span_38 | 張飛 | life.duel.name.zhangfei | Zhang Fei |
| lobby-hall-screen.json:700 | LobbyHallScreen_span_46 | 黃忠 | life.street.name.huang_zhong | Huang Zhong |
| lobby-hall-screen.json:861 | LobbyHallScreen_span_66 | 商城 | ui.lobby.shop | Shop |
| lobby-hall-screen.json:883 | LobbyHallScreen_span_65 | 培育 | lobby.city.cat.nurture | Nurture |
| lobby-hall-screen.json:981 | LobbyHallScreen_span_5 | 推進一季 | lobby.season.hud.advance | Advance（或 todayThree.task.advance_season 的 Advance one season，待定） |

完整清單（473 筆，含候選鍵與是否多義）：
/home/user/cloud-sim-work/r43-wt/docs/reports/ui-audit-lang/en-missing-textkey-r51.tsv

## 建議修法（未執行）
1. 逐檔為無 textKey 的 label 補 `textKey`（鍵名選定後，直接寫進版面 json）。
2. 對多義的 103 筆人工判斷。
3. 補完後以 `node` 重跑掃描，確認無 textKey 且有譯文的 label 歸零（或僅剩已判定可留中文者）。
4. 不在 UILabelText 內做「中文原文反查鍵」，避免同字多義造成錯譯。
