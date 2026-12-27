# 先扣款或扣次數、選完才給：關頁／切場景／重開全掃

底：fe7aeec738＋v66-on-fe7aeec738-r2.patch。「實測」＝測試重現；其餘只讀碼。重複卡彈窗另見 dup-card-closed.md。

## 會丟，已附補丁 `docs/patches/dc-20-pending-choice.patch`
| 項目 | 原本 | 改法 |
|---|---|---|
| 生活場景偶遇 | 開了沒選就關面板，之後任何地點都遇不到人（`pending` 有存檔、沒人清），不必重開 | 再開時擺回同一位的選項（`LifeEncounterPanel.ts`，實測） |
| 街頭路人小委託 | 練習次數在做成當下扣並存檔，銀兩要等面板關掉；中間重開就少了謝禮 | 做成當下入帳存檔，和扣次數同一筆；面板關掉才開謝禮頁（`LifeStreetEncounter.ts`，實測） |

不加存檔欄位、不改金額與機率、沒改 `shared/`。

## 會丟，要加欄位才修得了（只寫方案）
| 項目 | 丟什麼 | 位置 | 方案 |
|---|---|---|---|
| 主公拜訪／戰報抉擇 | 整份抉擇的獎懲（只在模組記憶體） | `LordInteractionFlow.ts:135`、`LordVisitStore.ts` | 待決戰報存檔 |
| 戰勝頓悟邀請 | 學習機會 | `PrisonerEpiphanyAsk.ts:21`、`GameSession` `_victoryEpiphanyClan` | 待答邀請存檔 |
| 釋放俘虜後頓悟 | 學習機會（俘虜已放走） | `GameSession.acceptReleaseEpiphany` | 同上 |

## 其他
- 料理小遊戲結果頁關掉前重開會丟獎勵，但 `life-cooking-shop.json` 目前 `enabled: false`，沒改。
- 短暫非同步空窗（不需玩家操作、未實測）：命運商店兌換、學府入學扣令、招賢館扣金、道具商店扣靈玉、場景棋局、試用傭兵贈禮佇列。
- 讀碼判定安全：打工／練習／店面小遊戲、街頭事件、書信、爭風、季節事件、城中偶遇、出遊與福袋、極限挑戰、攻城、畢業配點、學府事件、年終典禮、婚事、贖俘、教官／支援抽、開蒙、轉職。

## 測試
全套 24257 過、2 紅（`SeasonInterrupt` 兩項，乾淨 fe7aeec738 全套同樣紅、單跑會過）；bypass／selfdraw／tsc 皆 0；`assets/scripts` 無新的 TS2304／TS2552。沒在瀏覽器點過。
