# 生活圈活動清單與記分點（2026-12-28，C 線，唯讀盤點）

基底：`origin/cloud/v66-r29`（2572e98dde）。只讀，沒有改任何程式。

## 現況
- 城市經驗目前**沒有實作**：只有型別（CityContract.ts 的 CityExpSource、CityExpView、cityExpView()），沒有任何地方寫入城市經驗。因此下表「城」欄全部為「無」，活動還沒有歸屬到哪一座城。
- 21 個點名活動：17 個有完成紀錄點，4 個**目前沒有紀錄**（開店、上課、比武、學堂）。
- 技能遊戲註冊表共 58 種，全部走同一個紀錄點（GameSession.ts:3002 applyLifeSkillPractice，由 LifeSkillPracticePanel.ts:1020 呼叫）。
- 開場三種：打鐵（smithing）、茶樓（music_tea，茶）、打獵（hunting）。學堂沒有紀錄，不能當開場。

## 活動表
| id | 名稱 | 誰 | 記分點 | 城 | 備註 |
|---|---|---|---|---|---|
| fishing | 釣魚 | 武將／市民 | GameSession.ts:3002（LifeSkillPracticePanel.ts:1020）；打工版 LifeWorkDesk.ts:121 | 無 | 打工釣魚走 FishingMiniGameRules |
| trading | 買賣 | 玩家／商人 | MarketTradeTick.ts:221（完成的成交 records.push） | 無 | 意圖在 GeneralTradeDecision，不是紀錄 |
| smithing | 打鐵 | 武將 | GameSession.ts:3002 | 無 | 開場 |
| hunting | 打獵 | 武將 | GameSession.ts:3002 | 無 | 開場 |
| ferrying | 擺渡 | 武將 | GameSession.ts:3002 | 無 | |
| herbal | 採藥 | 武將 | GameSession.ts:3002；打工版 LifeWorkDesk.ts:121 | 無 | 打工版走 HerbMiniGameRules |
| cooking_brew | 烹飪 | 武將 | LifeProtoScene.ts:6199 applyCookingReward | 無 | |
| music_tea | 茶 | 武將 | GameSession.ts:3002 | 無 | 茶樓開場 |
| tea_roast | 烘茶 | 武將 | GameSession.ts:3002 | 無 | |
| weaving | 織 | 武將 | GameSession.ts:3002 | 無 | |
| pottery | 陶 | 武將 | GameSession.ts:3002 | 無 | |
| carpentry | 木工 | 武將 | GameSession.ts:3002 | 無 | |
| storytelling | 說書 | 武將 | LifeProtoScene.ts:6157 listenStory；面板路徑亦有 | 無 | |
| sparring | 切磋 | 武將／玩家 | DuelSparLaunch.ts:131、LifeCityMapPanel.ts:595（sparWriteBack）；結算 DuelSpar.ts:133 | 無 | 不在技能註冊表；目前無經驗 |
| wrestling | 比武（摔角類技能） | 武將 | GameSession.ts:3002 | 無 | 與下方「比武」不同 |
| street_stall | 擺攤 | 商人／市民 | LifeProtoScene.ts:6268 settleShopGame → GameSession.ts:3002 | 無 | |
| work | 打工 | 武將／市民 | LifeWorkDesk.ts:121（commit）；workMini LifeWorkDesk.ts:91；workAuto LifeWorkDesk.ts:99–103 | 無 | |
| banquet | 宴飲 | 武將 | GameSession.ts:2145 service.addPair('wine-banquet') | 無 | 只加好感，沒有生活經驗 |
| outing | 巡城（出巡） | 武將 | OutingFlow.ts:127 完成回呼；GameSession.ts:5288 claimOutingDailyJade | 無 | 生活經驗經 OutingLinks；確切寫入點未追 |
| academy_class | 上課（學府） | 武將 | **目前沒有紀錄**（只有 LifeWhereabouts.ts:64 的學府狀態） | 無 | |
| academy | 學堂 | 武將 | **目前沒有紀錄**（AcademyGraduationSequence.ts:221 是結業，不是上課） | 無 | |
| shop_open | 開店 | 商人 | **目前沒有紀錄** | 無 | |
| mishap_duel | 比武（武將間小劇場） | 武將 | **目前沒有紀錄**（LifeMishapEvents 只是武將之間的隨機劇場，不計玩家活動） | 無 | |
| 其餘 46 種技能 | acupuncture、appraisal、archery、beekeeping、bonesetting、calligraphy、chess_art、dagger、decoction、divination、drumming、dyeing、farming、flute、foraging、horse_care、jade_carving、massage、midwife、noodles、painting、paper_making、pickling、poetry、puppetry、riddles、rope、seal_carving、singing、snacks、spear_drill、staff、stargazing、sword_dance、tofu | 武將 | GameSession.ts:3002 | 無 | 同一紀錄點 |

## 給 A 線的注意
- 「武將／市民」只是依 UI 來源的分類；確切是誰在生活圈做，要看生活週行程，尚未逐一確認。
- 記分應在 GameSession.ts:3002 一處掛上（技能遊戲大宗），並依主角色所在城歸屬；其他點各自掛。
- 名稱欄是 i18n 鍵的中文意思，未對照語系檔。
