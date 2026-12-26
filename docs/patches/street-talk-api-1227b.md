# 大街台詞接口 完整第一版（1227-b，資料與規則層）

## 接口（assets/scripts/core/dialogue/StreetTalkService.ts）
```ts
actionsFor(generalId): StreetActionId[]        // 做不到的不回
relationFor(generalId): 'hostile'|'stranger'|'acquaintance'|'friend'|'family'
canGift(generalId, { tag?, romantic? }): boolean   // 禮物列用它過濾
talk(generalId, action, { giftTaste?, gift?, recentTags?, season?, period?, place? }): Promise<{
  line; lineKey; source: 'cache'|'remoteCache'|'generated'|'bundled';
  firstEver: boolean; bondChange: { delta: 0; persisted: false }; emote }>
```
不在 actionsFor 的動作、未成年送酒或情愛類，talk 會 reject。

## 接法
```ts
const street = new StreetTalkService({
  port: s.npcDialogue,
  source: createStreetDialogueStateSource(s.session, () => FriendshipService.getInstance(), s.dialogue.log),  // 含他國訪客
  rules: () => s.dialogue.rules,
  relationOf: createStreetRelationSource(s.session, (id) => FriendshipService.getInstance().get(id)),
  environment: createStreetEnvironmentSource(s.session),   // 新增：季節、時段
  translate: (k) => s.i18n.t(k),        // 依實際方法名調整
  locale: () => s.i18n.currentLocale,   // 一定要給，否則一律要繁中
  onLateLine: (id, action, line, firstEver) => {},
});
```
整場共用一個實例。generalId 傳武將正式 id（zhang-fei）。
送禮：`street.canGift(id, { tag: reactionTag })` 濾掉後再列；talk 時傳 `gift: { tag }`。

## 規則
- 他國訪客（不在名冊）：用 generals 原型（session.adultTemplateOf，需大廳已 setGeneralTemplates）推性格、性別、年齡；心情固定 NORMAL。
- 中台回句超過 30 字（中日文）或被擋：改隨包，同參數本次遊戲內不再送。
- 未滿 18 送禮必須傳 `gift: { tag }`（沒標籤寫 `tag: null`），沒傳就拒絕；canGift 同規則。
- 順序：手機快取 → 中台快取 → 現場產生 → 隨包；1.2 秒沒回用隨包，晚到的存起來。
- 中台關閉（STREET_TALK_REMOTE_DEFAULT=false）；關掉時手機快取照讀。
- 徽章：只有現場產生且中台回 firstEver 才 true；預產、中台快取、手機快取、離線、隨包都 false。只回布林，畫面不提示。
- 地點只收 STREET_PLACES（street market teahouse garden temple gate dock palace home camp），其他當 street。
- 送出內容只有分類代碼；季節、時段、互動標籤、喜好不在清單內就丟掉。
- 未滿 18 或年齡不明：只用隨包，不向中台要；不出夫妻專屬動作；擋 tag_wine 與 romantic。
- 隨包：14 組各 3 句中性旁白（life.street_talk.line.*，i18n-requests/street-talk-api-1227b.json）。

## 驗收對照（tests/StreetTalkApi.test.ts）
| R | 測試名稱開頭 | 內容 |
|---|---|---|
| R02 | 「R02 只改「X」…」11 條、「R02 九類欄位全部在送出內容裡…」 | 逐類改，比快取鍵與攔下的 XHR 字串 |
| R03 | 「R03 手機快取→…」「R03 中台斷線…」「R03 中台沒回：真計時器 1.2 秒…」 | 次數、第二次 0 次、斷線與逾時 |
| R04 | 「R04 送出的完整內容沒有玩家名字或帳號」 | 假名字帳號放進遊戲狀態與各參數，查整包 |
| R05 | 「R05 陌生／相識／好友／家人／交惡…」5 條 | 成年與未成年清單鎖住、送禮過濾 |

驗證：tsc 0 錯；StreetTalkApi 39 過；16 個 Dialogue 相關套件在前一版通過（這次未改共用檔，未重跑）；i18n-requests-check OK。全套未跑。
突變驗證（訪客、長句、gift 併入、逾時 2400、晚到 cacheHit、kinship、假 port 卡住、未成年送禮）八項皆轉紅。

## 限制與暫定
- 禮物只看一個 tag；多標籤的作品含酒時，畫面要傳 tag_wine。
- 手機快取只在記憶體，重開遊戲就沒了（不改存檔欄位）。
- 中台欄位 firstEver、cacheHit 是暫定名；中台端要靠 cacheHit 標出預產與快取。每日上限、30 字與現代詞過濾屬中台端，未做。
- 「對象類別」目前固定是玩家（targetKind=player），沒有武將對武將入口。
- 時段取裝置鐘點（遊戲內沒有時段）；地點清單是暫定代碼。
- 情愛類禮物目前沒有資料來源標 romantic，只有酒（tag_wine）實際擋得到。
- 表情固定對照、交情變化一律 0 未落帳；結拜（玩家與武將）無資料未判。
- 畫面（環形選單、演出、禮物列、徽章）未碰。
