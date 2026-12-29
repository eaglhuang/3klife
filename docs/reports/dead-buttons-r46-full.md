# r46 「按了沒反應」完整掃描（逐筆核對版，只列清單，未改程式）

- 基準：cloud/v66-r46，SHA 2b6fe4e993746470835e1118e2d01dddc5b61fa4（唯讀 git show／git grep，未 checkout）
- 範圍：assets/scripts 中掛在點擊／觸控上的處理與其可選回呼（窄化後共 91 列：空函式 47、可選回呼 36、條件 return 7、prefab 綁定 1）。
- 本版取代 dead-buttons-r46.md 的抽查結論。前版是抽查，本版逐筆核對窄化後的全部列。
- 寬篩（guard_return 3860 等）未逐筆判定，因為它們多為非點擊的資料檢查，不在按鈕範圍內。

## 一、死按鈕（確認或高度可能）

| # | 檔:行 | 按鈕 | 玩家情境 | 嚴重度 |
|---|---|---|---|---|
| 1 | ui/core/AcademySupportDeckController.ts:126／132 | btnDeckBack、btnDeckConfirm | 控制器全 assets 無實例化，玩家走不到；屬殘留程式，不是可見的死按鈕 | 低（殘留） |
| 2 | ui/life/cocos/LifeHeadBubble.ts:216 | onTap 分支 | 兩個呼叫者（LifeCityMapPanel.ts:564、LifeDuo100Player.ts:195）都沒傳 onTap，TOUCH_END 分支不註冊；若氣泡鈕可見，點了沒反應 | 低（需確認氣泡鈕是否可見） |
| 3 | ui/world/SeasonParadeLayer.ts（季末演出，實際使用中的層） | 季報頭條「調兵守城」「求援」 | 按鈕只在從未建立的 SeasonShowLayer.ts:744–747 產生，實際不渲染；玩家的同等入口是「迎戰」與「邀請援軍」（見 T 的追問答覆） | 中（缺捷徑，非唯一入口） |

注意：第 3 項依 T 裁示，屬於總PM 正在修的項目（已附證據寄 T）。

## 二、不確定（需 T 或 PM 裁示，玩家可觸及）

| # | 檔:行 | 玩家情境 | 結果 | 嚴重度 |
|---|---|---|---|---|
| 4 | ui/scenes/LobbyScene.ts:10334 | 守城窗開著時，狀態改變使 forfeitUndefendedYearEnd 回 null（GameSession.ts:8134），點「照樣換季」 | 窗關閉，但不換季，無提示 | **中**（玩家會以為按了沒反應，且存在不換季的情況） |
| 5 | ui/life/cocos/GeneralDetailSkillsChild.ts:157 | 武將資料未載入（cfg 空）時點「奧義覺醒」 | 無反應；覺醒失敗（:159–162）只寫 log，無提示 | 中低 |
| 6 | ui/scenes/LobbyScene.ts:11155（11150、11327 綁同一 handler） | 人物頁，_characterDs3General 為空時點「日誌」 | 無反應 | 低 |

## 三、設計或不可達（不列為問題）

- 空函式 5：BattleSupportRowComposite.ts:308；BattleTouchEnlargeApplier.ts:120、121（觸控穿透，註解有寫）；DetailSubWindow.ts:135（吃點擊不關窗）；UiRotationCover.ts:19（擋點擊）。皆設計。
- 條件 return（設計或不可達）：BattleEnemyStrategistChip.ts:155（info 空時整節點隱藏，不可達）；GeneralDetailChromePresenter.ts:511（同條件隱藏 shortcutRoot）；AcademyGoddessPrayerFx.ts:259（演出中按下無反應，設計）。
- ui/life/cocos 的空函式 TOUCH_START 監聽與遮罩：多數為「點外面不關」或吃掉點擊的遮罩（LifeProtoScene 1532、1533、4858、4862、6473、6474、6481；LifeShopGamePanel 207、208、213；LifeStablePanel 62、69；LifeVenueCardHost 232、233 等）。皆設計。
- LifeProtoScene.ts:6505（b.onTap?.()）：已定論。openInfoPanel 先關窗再呼叫 onTap?.()，無 onTap 的鈕只關窗，屬關閉鈕，設計。
- BattleUIBridge.ts:2991（_showRestartFailed 的 onClick）：已定論。846 傳 onBack（BattleScene.ts:750 提供），870 沒傳的是關閉鈕，ConfirmModal 只關窗。無死按鈕。

## 四、可選回呼：已確認有作用

- 36 個可選回呼中，有傳入的 35 個（例如 BattleScene.ts:747、PrisonCellPanel.ts:106、LobbyScene.ts:11505）。
- 沒傳入的 1 個：見第一節第 2 項（LifeHeadBubble 的 onTap）。
- 「有傳入」只核對到呼叫點與傳入點，未逐一確認傳入值非 null。

## 五、主要頁的條件 return（④）

以下為窄化清單中的 7 筆，實際判定如上（第二、三節）。主要頁逐頁「在什麼情況按了沒反應」的完整矩陣，本版只涵蓋這 7 筆，未涵蓋其他頁的條件分支。若 T 要完整矩陣，需另派。

## 六、覆蓋與限制

- 覆蓋：窄化 91 列已逐一核對，其中 ui/life/cocos 約 51 列（兩位 reader 分組，有重疊）、其他目錄 32 列，prefab 1 列（存在性核對）。
- 限制：清單來自關鍵字綁定比對，抓不到動態綁定與資料驅動綁定；prefab 的 clickEvents 只解析 1 筆；寬篩未逐筆判定；readers 只讀，未寫檔（本報告由 D 落檔）。
- 誤判已排除：RewardPresentation.ts:75、OrientationManager.ts:135、PrisonerDisposalController.ts:226、TenYearTrialPage.ts:66，以及 list 中部分錯誤的 evidence 行（例如 LifeListingBoardPanel.ts:74 指向 BattleResumeSession 的錯誤證據）。
