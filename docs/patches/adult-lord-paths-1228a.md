# 當家年齡閘：喝酒、生子、親密動作（底 cloud/stack-1228-a e01aa3df5e）

套用順序：先 adult-lord-marriage-1228a.patch，再 adult-lord-paths-1228a.patch。當家＝帶隊主將（`GameSession.isAdultHousehold`）。

| 路徑（檔:行） | 原本查對方 | 原本查當家 | 現在 |
|--|--|--|--|
| 名酒宴飲 GameSession.ts:1839、OathHallController.ts:218 | 有（雙方） | 只有主將剛好是主人時 | 兩邊都查；確認與扣酒前擋、顯示原因 |
| 送含酒作品 GameSession.ts:3388（送禮窗、作品頁） | 有 | 無 | 補；作品留著、顯示原因 |
| 名酒結義 GameSession.ts:1957、MercenaryPanelController.ts:163 | 無 | 無 | 兩邊都補；點數結義不受限 |
| 結義儀式「對飲」句 MercenaryOath.ts:159 | 無 | 無 | 兩邊都補（拿掉那一句） |
| 結緣生子 BreedingService.ts:272、BreedingService.ts:225、ServiceLoader.ts:199 | 有（20 歲） | 只有當家剛好是父母時 | 補；不扣精力、不清道具 |
| 生活圈換季生子 GameSession.ts:2957 | 無（只在結親時查） | 無 | 查雙親本人（當家參與時即查當家） |
| 生活圈結親 LifeBonds.ts:201 | 有（雙方） | 當家參與時即雙方之一 | 未改 |
| 大街夫妻專屬動作、酒禮 StreetTalkGameAdapter.ts:19 | 有 | 無 | 補（目前沒有畫面呼叫它，只有測試） |
| 提親／求婚／媒人／吃醋 GameSession.ts:2329 | 有 | 有（前一個提交） | 未改 |
| 喜宴敬酒 LifeProtoScene.ts:3169 | 有（經提親） | 有（經提親） | 未改 |

## 沒改（要裁決）
- 大街「擁抱」：現在給家人與好友，不查任何一方年齡；當成一般友誼動作保留。
- 出遊事件選項「敬酒笑著邀共舞」（OutingRegionEvents.ts e06）：不查任何人年齡，屬事件文案。
- 友誼表的 bonding_date_dialogue（約會對談）：沒有任何程式呼叫，無路徑可擋。
- 台詞層（isLineBlockedFor）只看說話的武將，不看當家；對玩家邀酒的台詞在未成年當家時仍可能出現。

## 成年當家會被誤擋的情況
判定讀名冊上主將那一筆的 age（不在名冊才讀原型）。以下都算年齡不明而擋下：沒有指定主將（`startNewGame` 不設主將；舊存檔缺 leadGeneralId）；名冊那筆缺 age（即使原型有）；主將 id 名冊與原型都查不到。
生子另外：雙親任一人名冊缺 age 就不生；之後補上年齡會一次補生到期的胎次。

## i18n
申請檔 i18n-requests/PROG-adult-paths.json（3 鍵）；主翻譯檔未改。

## 驗證
tsc -p tsconfig.test.json 0 錯。新套件 AdultPaths 21 過；暫時讓 isAdultHousehold 恆真時 12 紅，已還原。
相關套件通過；三個舊測試補前提（MercenaryWineBond、SlowSaveDoubleTapBond 補成年當家，StreetTalkApi 補 isAdultHousehold）。
未跑全套、未上實機；畫面接線只有原始碼比對。
