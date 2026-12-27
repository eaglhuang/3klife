# 大街／學府繪製次數、看不見的大廳宿主、離開大街多留 52MB（v64，只量不改）

## 最大的一項：看不見的宿主一直在畫
實測方法：在頁面裡把節點 `active=false`，讀繪製次數差，前後截圖比對（除動畫外相同）。
| 畫面 | 原本 | 關掉後 | 逐步 |
|---|---|---|---|
| 大廳 | 137 | **75** | LeadSelectHost −15、DeckSelectHost −13、CityHubHost −34 |
| 大街 | 241 | **110** | LobbyHallHost −62、CityHubHost −34、LeadSelectHost −17、DeckSelectHost −11、Year1GoalsHost −7 |
| 學府 | 284 | **154** | LobbyHallHost −65、CityHubHost −36、LeadSelectHost −15、DeckSelectHost −14 |
| 戰鬥結算（另見 battle-drawcalls） | 232 | 38 | 彈窗底下整個戰場 |

最小改法：全螢幕畫面打開時把底下宿主設 `active=false`（或掛 UIOpacity 0，引擎合批會跳過），關閉還原；大廳的 LeadSelect／DeckSelect／CityHub 沒開時不該是 active。注意還原路徑與依賴 onEnable 的刷新，需逐一試。只做這項，大街、學府、大廳都回到 200 以內。

## 大街剩下的前三名（未關任何宿主時的歸類）
1. 名冊橫列 VenueRosterRail：30（圖 21＋字 9）
2. 長街招牌 LongStreetPlates：32（Graphics 16＋字 16）→ 招牌底板畫進同一支 Graphics、文字同層
3. 人物 Actors：27（Graphics 17＋圖 5＋字 5）

## 學府剩下的前三名
1. UxPainter 的 Graphics：69（每塊圓角底各一支）→ 合併成少數幾支 Graphics
2. UxPainter 的文字 30、圖 14
3. AcademyEnrollRootCard：字 22、圖 14（和 UxPainter 是否畫了兩套同內容，沒查）

## 離開大街多留 52MB
全部是 `life/skill-art/` 頂層 52 張技能圖（每張約 1MB），另有 0.3MB 文字畫布。離開後沒有任何節點的 SpriteFrame 指到它們，只剩資源快取持有（refCount 1）。
來源推定：`LifeProtoScene` 建練習熱點時逐點 `resources.load` 技能圖（`applyPracticeSpotIcon`，熱點 54 個），載入後沒有釋放。這條是讀程式推定，沒有用斷點確認呼叫次序。
最小改法（擇一）：熱點進畫面才載、離開大街時 decRef／release、或另做 128px 以下的熱點小圖（52 張約 3MB）。
