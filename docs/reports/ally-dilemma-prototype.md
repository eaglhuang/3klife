# 盟友兩難：現況與可點原型（ally-dilemma-prototype-1231f.patch）

底：cloud/stack-1230-a。開關 `ALLY_DILEMMA_FEATURE` 預設關。

**現況**：規則 `AllyDilemma.ts` 沒有任何正式呼叫者。玩家從「邀請援軍」→ `GameSession.inviteAllyAid` → `sendAllyAidRequest` 直接擲成敗，兩難那一步沒插進去。

**這次加的（只新增檔案）**：接線函式 `sendAllyAidRequestWithDilemma`、四步可點畫面（請援→表態→邦交增減→結果）`openAllyDilemmaPrototype`、測試 4 個。全套 24079 過、5 紅缺圖。

**還差（要改現有檔，這次沒做）**：
1. `GameSession.inviteAllyAid` 改呼叫新函式，並提供「哪些盟友也和敵方有盟約」的資料。
2. 在遊戲裡開原型畫面的入口。
3. 兩難台詞在 `ally-dilemma-strings.json`，不在翻譯表，畫面要用的查詢函式得讀得到它。
4. 邦交增減只算不存。
5. 畫面沒在真 Cocos 看過。
