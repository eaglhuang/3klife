# 大街台詞接口（1227-b 第一包，資料與規則層）

## 接口型別（assets/scripts/core/dialogue/StreetTalkService.ts）
```ts
type StreetActionId = 'talk'|'gift'|'greet'|'smile'|'handshake'|'ask'|'highfive'|'hug'|'special'|'patHead'|'apologize'|'coldGlare';
actionsFor(generalId): StreetActionId[]          // 依顯示優先序；做不到的不回
relationFor(generalId): 'hostile'|'stranger'|'acquaintance'|'friend'|'family'
talk(generalId, action, { giftTaste?, recentTags?, season?, period?, place? }): Promise<{
  line: string; lineKey: string|null;            // 隨包才有 lineKey
  source: 'cache'|'remoteCache'|'generated'|'bundled';
  firstEver: boolean;
  bondChange: { delta: number; persisted: false };
  emote: 'heart'|'anger'|'sweat'|'exclaim'|'question'|'music';
}>                                               // 不在 actionsFor 的動作會 reject
```

## 呼叫範例
```ts
const s = services();
const street = new StreetTalkService({
  port: s.npcDialogue,
  source: createGameDialogueStateSource(s.session, () => FriendshipService.getInstance(), s.dialogue.log),
  rules: () => s.dialogue.rules,
  relationOf: createStreetRelationSource(s.session, (id) => FriendshipService.getInstance().get(id)),
  translate: (k) => s.i18n.t(k),                 // 依實際 i18n 方法名調整
  locale: () => s.i18n.currentLocale,            // 一定要給，否則一律要繁中（欄位名依實際 i18n 調整）
  onLateLine: (id, action, line, firstEver) => {}, // 晚到的「全世界第一句」只有這裡拿得到
});
const actions = street.actionsFor(id);
const r = await street.talk(id, 'greet', { place: 'street' });  // 先演動作，再填台詞
```
整場共用一個實例（快取在實例裡）。
generalId 要傳武將的正式 id（連字號，如 zhang-fei），不要傳街上小人的代號（底線），否則交情 0、視為未成年。

## 關係判定
- 交惡：交情 ≤ -20（沿用宿敵門檻），優先於家人。只有賠不是、冷冷看一眼、送禮。
- 陌生 <20、相識 20～39、好友 ≥40（沿用 friendshipTierOf）。
- 夫妻＝家族名冊 spouse；自己的孩子＝親生或收養（家臣之子不算）。
- 未滿 18 或年齡不明：不出夫妻專屬動作；動作表本身沒有喝酒類；一律只用隨包台詞，不向中台要。
- **畫面端要做**：送禮列對未滿 18 不放酒類（本接口只收喜歡／普通／討厭，擋不到品項）。
- 中文、日文超過 30 字的句子不用，改隨包。
- 交情不到 20 的家人也有請教、握手（規格表可讀成累加或不累加，請畫面組指正）。

## 假資料／暫定
- 交情變化一律 0，未落帳，不寫存檔。
- 表情是固定對照表（送禮依喜歡／普通／討厭）。
- 中台欄位 firstEver、cacheHit 是暫定名，中台還沒實作。
- 隨包是中性旁白，每類 1～2 句。

## 未接
- 結拜：現有盟約只在武將之間，沒有玩家與武將結拜的資料，目前不判。
- 中台開關 STREET_TALK_REMOTE_DEFAULT=false（可用 remoteEnabled 注入）；每日上限、徽章收藏未做。
- 晚到台詞只存在記憶體（沿用 DialogueRequester），重開遊戲就沒了。
- 不在名冊的路人推不出性格與心情，開中台後仍只用隨包。
- 動作鈕的兩字標籤、禮物列、演出、30 字與現代詞過濾（中台端）未做。
- 六顆上限由畫面裁切（好友、家人可能超過六個）。

## 翻譯鍵
i18n-requests/street-talk-api-1227b.json（life.street_talk.line.*）；併入前用 StreetTalkBundledLines.ts 的繁中底稿。
