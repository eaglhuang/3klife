// @spec-source → 總PM 2026-12-26：戀愛、結親、喝酒只給成年人（docs/patches/adult-only-gate-1227a.patch）
/**
 * AdultGate — 全遊戲唯一的「能不能碰戀愛／喝酒內容」判定（純 TS）。
 * 未滿 18＝未成年；年齡不明一律當未成年，不放行。
 * 年齡要用**實際年齡**（名冊上的那一筆；少年版是 15 歲起），不要拿 generals.json 的成年模板去判。
 * 新增提親、喝酒入口一律呼叫這裡；tests/AdultGate.test.ts 會掃配偶寫入點。
 */
import { ADULT_ONLY_AGE, isAdultAge } from '../../shared/rules/AgeGate';

export { ADULT_ONLY_AGE, isAdultAge };
/** 含酒的生活作品送禮標籤 */
export const WINE_GIFT_TAG = 'tag_wine';

let actualAgeSource: ((generalId: string) => number | undefined) | null = null;

/** GameSession 啟動時掛上；沒掛＝年齡不明＝不放行 */
export function setActualAgeSource(source: ((generalId: string) => number | undefined) | null): void {
    actualAgeSource = source;
}

/** 當家未成年（或年齡不明）時的說明；判定在 GameSession.isAdultHousehold */
export const HOUSEHOLD_MINOR_KEY = 'ui.marriage.household_minor';
export const HOUSEHOLD_MINOR_TEXT = '當家未滿 18 歲，還不能談婚事。';

/** 沒有帶隊主將（或百姓年裡成年人帶隊）時的中性說明：不能講成「未滿 18」 */
export const HOUSEHOLD_UNSET_KEY = 'ui.marriage.household_unset';
export const HOUSEHOLD_UNSET_TEXT = '現在還不能談婚事。';

/** 當家／對方未成年時擋下喝酒、送酒、結緣生子的說明（畫面走 i18n.tr，這裡是內建中文） */
export const HOUSEHOLD_WINE_KEY = 'ui.adult.household_wine';
export const HOUSEHOLD_WINE_TEXT = '當家未滿 18 歲，不能碰酒。';
export const GUEST_WINE_KEY = 'ui.adult.guest_wine';
export const GUEST_WINE_TEXT = '對方未滿 18 歲，不能喝酒。';
export const HOUSEHOLD_BREED_KEY = 'ui.adult.household_breed';
export const HOUSEHOLD_BREED_TEXT = '當家未滿 18 歲，還不能結緣生子';

export function isAdultId(generalId: string): boolean {
    return isAdultAge(actualAgeSource?.(generalId));
}

/**
 * 未滿 18 的角色不能「自己講出口」的喝酒／請酒／討酒句（總PM：喝酒只給成年人）。
 * 只標記、不改台詞；勸戒酒、怕誤事的句子不列。比對整句原文，台詞改字時這裡要跟著改（tests/MinorLines.test.ts 會抓）。
 * 成年人照常講同一句。
 */
export const MINOR_BLOCKED_LINES: ReadonlySet<string> = new Set([
    // 大廳 lobby-lines 關羽（四語）
    '有酒有友，夫復何求，哈哈哈！',
    '今天這酒香得很，連刀都想喝一口。',
    '哈，禮輕情義重，謝啦，改日我請你喝酒。',
    '有酒有友，夫复何求，哈哈哈！',
    '今天这酒香得很，连刀都想喝一口。',
    '哈，礼轻情义重，谢啦，改日我请你喝酒。',
    'Good wine, good friends, what more could I want? Ha ha!',
    'This wine smells so good today, even my blade wants a sip.',
    'Ha, small gift, big heart. Thanks, I\'ll buy you a drink sometime.',
    '酒があり、友がいる。これ以上何を望もうか、はっはっは！',
    '今日の酒はやけに香りがいい。刀まで一口飲みたがってるぞ。',
    'はは、贈り物は軽くとも心は重い。ありがとう、いつか酒をおごらせてくれ。',
    // 沒有「酒」字的邀酒句：大廳 happy、好感 greet／thanks（四語）
    '難得高興，要不要陪我喝一杯？',
    '难得高兴，要不要陪我喝一杯？',
    'Feeling good! Care to share a drink?',
    '気分がいいな！一杯付き合わないか？',
    '來得正好，陪我喝一杯如何？',
    '来得正好，陪我喝一杯如何？',
    'Good timing. Want to grab a drink?',
    'ちょうど良いところに。一杯どうだ？',
    '哈，你來啦！今天有空喝一杯？',
    '哈，你来啦！今天有空喝一杯？',
    'Ha, you\'re here! Free for a drink today?',
    'おい、来たか！今日は一杯付き合わないか？',
    '哈哈，夠義氣！這杯我請你。',
    '哈哈，够义气！这杯我请你。',
    'Ha! That\'s what I like about you. Drinks are on me!',
    'はは、さすがだ！今日の酒は俺のおごりだ。',
    // 抽卡 general-gacha-lines
    '關某在此，主公且溫一杯酒，待某去去就回。',
    // 節令 season/autumn 關羽（四語）
    '這季節的螃蟹最肥，等會兒讓廚房弄一盤來下酒。',
    '这季节的螃蟹最肥，等会儿让厨房弄一盘来下酒。',
    'Crabs are at their best this season. Have the kitchen cook a plate for our drinks.',
    'この季節のカニは一番うまい。台所に頼んで、酒の肴に一皿用意させよう。',
    // 抓放 grabdrop（酒館、遞酒）
    '酒館我愛去，溫一壺熱酒，聽人聊聊外頭的消息，舒服。',
    '進了酒館，腰桿自然就鬆了，這裡的酒氣讓人踏實。',
    '掌櫃的，來壺熱酒，我先把鬍子理好，再慢慢喝。',
    '茶館太安靜，坐久了我渾身不自在，還是酒館熱鬧些。',
    '好酒！先別開封，等我寫封信給大哥，再慢慢品。',
    '這酒香得很，可惜酒溫要剛好，我最講究這個。',
    '放著就行，酒涼了我可不喝，等熱一熱再說。',
    '喝一小口行，多了可就誤事了。',
    // 通用句：鬥嘴「輸了你請酒」
    '比就比，誰怕誰，輸了你請酒。',
    '比就比，谁怕谁，输了你请酒。',
    'You\'re on! Loser buys drinks.',
    '望むところだ。負けたら酒おごれ。',
    // 通用句：市集小人「我要喝酒」
    '茶水淡出鳥了，我要喝酒！',
    '茶水淡出鸟了，我要喝酒！',
    'This tea\'s so bland. Wine!',
    '茶は味気ない、酒をくれ！',
    // 通用句：店內與想法泡泡的討酒、分酒
    '來碗酒，今天的事先放下。',
    '酒香飄出來，聞著就想坐下。',
    '你是我的好兄弟，這口酒我分你一半。',
    '来碗酒，今天的事先放下。',
    '酒香飘出来，闻着就想坐下。',
    '你是我的好兄弟，这口酒我分你一半。',
    'A bowl of wine. Today\'s troubles can wait.',
    'The smell of wine drifts out, and I just want to sit down.',
    'You\'re my brother. Have half my drink.',
    '酒を一杯くれ。今日のことは一旦置いておこう。',
    '酒の香りに誘われて、つい腰を下ろしたくなる。',
    'お前は兄弟同然だ。この酒、半分やるよ。',
    // 烹飪場景句：講酒香的那句
    '酒香飄出去，客人準會循味而來。',
    '酒香飘出去，客人准会循味而来。',
    'The aroma drifts out; the guests will follow their noses.',
    '酒の香りが流れれば、客は自然と来るさ。',
]);

/** 對著當家開口邀酒／請酒的句子（MINOR_BLOCKED_LINES 的子集）：當家未成年時，成年人也不講 */
export const HOUSEHOLD_INVITE_LINES: ReadonlySet<string> = new Set([
    '哈，禮輕情義重，謝啦，改日我請你喝酒。',
    '哈，礼轻情义重，谢啦，改日我请你喝酒。',
    'Ha, small gift, big heart. Thanks, I\'ll buy you a drink sometime.',
    'はは、贈り物は軽くとも心は重い。ありがとう、いつか酒をおごらせてくれ。',
    '難得高興，要不要陪我喝一杯？',
    '难得高兴，要不要陪我喝一杯？',
    'Feeling good! Care to share a drink?',
    '気分がいいな！一杯付き合わないか？',
    '來得正好，陪我喝一杯如何？',
    '来得正好，陪我喝一杯如何？',
    'Good timing. Want to grab a drink?',
    'ちょうど良いところに。一杯どうだ？',
    '哈，你來啦！今天有空喝一杯？',
    '哈，你来啦！今天有空喝一杯？',
    'Ha, you\'re here! Free for a drink today?',
    'おい、来たか！今日は一杯付き合わないか？',
    '哈哈，夠義氣！這杯我請你。',
    '哈哈，够义气！这杯我请你。',
    'Ha! That\'s what I like about you. Drinks are on me!',
    'はは、さすがだ！今日の酒は俺のおごりだ。',
]);

let householdAdultSource: (() => boolean) | null = null;

/** GameSession 啟動時掛上；沒掛＝只看說話的人 */
export function setHouseholdAdultSource(source: (() => boolean) | null): void {
    householdAdultSource = source;
}

/** 這句台詞能不能讓這位角色講；年齡不明一律當未成年 */
export function isLineBlockedFor(generalId: string, text: string | null | undefined): boolean {
    if (!text) return false;
    const line = text.trim();
    if (HOUSEHOLD_INVITE_LINES.has(line) && householdAdultSource?.() === false) return true;
    return MINOR_BLOCKED_LINES.has(line) && !isAdultId(generalId);
}

/** 未滿 18 不能釀酒：烹飪技能對他就是「做菜」，不出酒類作品、不講釀酒句 */
export const BREW_SKILL_ID = 'cooking_brew';
const BREW_WORDS = /酒|釀|酿|醸|\bwines?\b|\bbrew/i;

/** 這個字串（作品名或台詞）是不是在講酒、釀酒 */
export function mentionsBrew(text: string): boolean {
    return BREW_WORDS.test(text);
}

/** 未成年的烹飪技能顯示名（主翻譯檔未收，暫用中文） */
export const BREWLESS_SKILL_NAME = '做菜';

export function isBrewBarred(generalId: string, skillId: string): boolean {
    return skillId === BREW_SKILL_ID && !isAdultId(generalId);
}
