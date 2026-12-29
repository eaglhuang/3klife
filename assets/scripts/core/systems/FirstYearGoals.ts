/**
 * FirstYearGoals — 第一年新流程的首年目標表與中文後備（純邏輯，不依賴 cc）
 *
 * 春：找活路、認識六少年／夏：打工練手藝、交到一位熟人／秋：打黃巾、阿米名帖／冬：打退黃巾殘部夜襲、歲末結算／第 2 年春：入學。
 * 存檔只記 id：沿用原表的 id 與 bundle（提親拿掉），新步驟的 id 見 FIRST_YEAR_ONLY_GOAL_IDS；銀兩合計與原表相同。
 * 只有新流程存檔會拿到這張表（GameSession.year1GoalTable）。
 */
import { openingStoryFlagged } from './OpeningStory';
import { FIRST_YEAR_STORY_STAGE_ID, firstYearFlowConfig } from './FirstYearFlow';
import type { Year1GoalDef, Year1GoalTable } from './Year1Goals';

/** 「守住城外」只認秋季黃巾劇情關（定義在 FirstYearFlow） */
export { FIRST_YEAR_STORY_STAGE_ID };

/** 冬季黃巾殘部小夜襲劇情關（關卡本身另一支做）；打完由祖茂託付孩子，這裡只認通關紀錄 */
export const FIRST_YEAR_RAID_STAGE_ID = 'first-year-winter-raid';

/** 「熟人」＝友誼五階的 acquaintance 下限（FriendshipService.friendshipTierOf） */
export const FIRST_YEAR_FRIEND_VALUE = 20;

/** 四季 1～4 的秋：黃巾關從這一季起出現 */
const AUTUMN = 3;

function keys(name: string): { nameKey: string; actionKey: string; toastKey: string } {
    return { nameKey: `year1.first.${name}.name`, actionKey: `year1.first.${name}.action`, toastKey: `year1.first.${name}.toast` };
}

/** season＝遊戲目前季節；秋季前「打仗」「名帖」兩步不給前往鈕，也不叫人出征 */
export function firstYearGoalTable(base: Year1GoalTable, season: number): Year1GoalTable {
    const of = (id: string): Year1GoalDef => {
        const goal = base.goals.find((g) => g.id === id);
        if (!goal) throw new Error(`[FirstYearGoals] year1-goals.json 缺少 ${id}`);
        return goal;
    };
    const added = (id: string, bundle: string, silver: number) => ({ id, reward: { silver, bundleId: `BUNDLE_Y1_GOAL_${bundle}` } });
    // 開場故事開著時黃巾關春天就到
    const opens = openingStoryFlagged() ? 1 : AUTUMN;
    const autumn = season >= opens;
    const settle = of('y1_first_talk');
    const work = of('y1_first_affairs');
    const battle = of('y1_first_battle');
    const letters = of('y1_first_recruit');
    const yearEnd = of('y1_top3_sprint');
    const goals: Year1GoalDef[] = [
        {
            // 住處沒有現成事件：先用春天做得到的「學一次手藝」代表找到活路
            ...settle, order: 1, season: 1, trigger: { type: 'learn-skill' }, nextAction: 'street',
            // 這時還沒有孩子：原本的親子好感不給
            reward: { silver: settle.reward.silver, bundleId: settle.reward.bundleId },
            ...keys('learn'), nameKey: 'year1.first.learn.name_v2', toastKey: 'year1.first.learn.toast_v2', actionKey: 'year1.first.learn.errand_guild_v3',
        },
        {
            ...added('y1_meet_youths', 'MEET_YOUTHS', 40), order: 2, season: 1,
            trigger: { type: 'meet-youths', min: firstYearFlowConfig().youthIds.length }, nextAction: 'street', ...keys('meet'),
        },
        { ...work, order: 3, season: 2, trigger: { type: 'help-neighbor' }, nextAction: 'street', ...keys('work'), toastKey: 'year1.first.work.toast_v2', actionKey: 'year1.first.work.summer_guild_v3' },
        {
            ...added('y1_first_friend', 'FIRST_FRIEND', 40), order: 4, season: 2,
            trigger: { type: 'friend', min: FIRST_YEAR_FRIEND_VALUE }, nextAction: 'street', ...keys('friend'), actionKey: 'year1.first.friend.action_v2',
        },
        {
            ...battle, order: 5, season: opens, trigger: { type: 'story-win' }, nextAction: autumn ? 'battle' : undefined,
            // 第一年沒有子嗣、用不到補元散，祈風令改給軍糧
            reward: { ...battle.reward, bundleId: 'BUNDLE_Y1_GOAL_FIRST_DEFEND' },
            ...keys('defend'), nameKey: 'year1.first.defend.name_v2', actionKey: autumn ? 'year1.first.defend.sortie_v2' : 'year1.first.defend.wait',
        },
        { ...letters, order: 6, season: opens, trigger: { type: 'ami-letters' }, // 'letters'＝直接開名帖
            nextAction: autumn ? 'letters' : undefined, ...keys('letters') },
        {
            ...added('y1_winter_raid', 'WINTER_RAID', 40), order: 7, season: 4, trigger: { type: 'winter-raid' },
            nextAction: season >= 4 ? 'battle' : undefined,
            ...keys('raid'), nameKey: 'year1.first.raid.name_v2', actionKey: season >= 4 ? 'year1.first.raid.action_v2' : 'year1.first.raid.wait',
        },
        {
            // 名次不論、典禮結算到就算；稱號原本要進前三，這裡不給
            ...yearEnd, order: 8, season: 4, trigger: { type: 'year-end-rank', maxRank: Number.MAX_SAFE_INTEGER },
            // 'season'＝按下去走大廳的推進一季（歲末盤點、夜襲攔截照舊）
            nextAction: season >= 4 ? 'season' : undefined,
            reward: { silver: yearEnd.reward.silver, bundleId: yearEnd.reward.bundleId },
            ...keys('year_end'), actionKey: 'year1.first.year_end.action_v2',
        },
        {
            ...added('y1_enroll_academy', 'ENROLL_ACADEMY', 30), order: 9, season: 1, followingYear: true,
            trigger: { type: 'academy-enroll' }, nextAction: 'academy', ...keys('enroll'),
        },
    ];
    return { ...base, grandSlamMin: 6, goals };
}

export const FIRST_YEAR_ZH: Readonly<Record<string, string>> = {
    'year1.first.learn.name_v2': '找份活路',
    'year1.first.learn.errand_guild_v3': '到公會打工，或到鐵匠鋪按「免費練習」練一次',
    'year1.first.learn.toast_v2': '有著落了！',
    'year1.first.meet.name': '認識六少年',
    'year1.first.meet.action': '上大街走走，認識六位少年',
    'year1.first.meet.toast': '六位少年都認識了',
    'year1.first.work.name': '打工練手藝',
    'year1.first.work.summer_guild_v3': '夏天到鐵匠鋪按「免費練習」練一次，或到公會打工',
    'year1.first.work.toast_v2': '幫上忙了！管事記你一筆。',
    'year1.first.friend.name': '交個熟人',
    'year1.first.friend.action_v2': '多找一位少年聊天、送禮，交情到 20（熟人）',
    'year1.first.friend.toast': '交到熟人了',
    'year1.first.defend.name_v2': '守住城郊',
    'year1.first.defend.wait': '秋天黃巾會來，先在街坊站穩腳步',
    'year1.first.defend.sortie_v2': '黃巾來了，回大廳按「出征」打城郊一仗',
    'year1.first.defend.toast': '守住了！街坊大娘的菜籃保住了。',
    'year1.first.letters.name': '阿米的名帖',
    'year1.first.letters.action': '打完黃巾，看看阿米的名帖',
    'year1.first.letters.toast': '名帖收下了',
    'year1.first.raid.name_v2': '黃巾夜襲',
    'year1.first.raid.wait': '冬天再說',
    'year1.first.raid.action_v2': '打退黃巾夜襲',
    'year1.first.raid.toast': '打退了',
    'year1.first.year_end.name': '歲末結算',
    'year1.first.year_end.action_v2': '過完冬天，看歲末典禮',
    'year1.first.year_end.toast': '第一年過完了',
    'year1.first.year_end.advance': '推進一季',
    'year1.first.season_done': '這一季的正事做完了。還可以打工、練手藝，或推進一季',
    'year1.first.season_done_short': '可打工、練手藝，或推進一季',
    'year1.first.season_done_title': '這一季的正事　已完成',
    'year1.first.summer_story': '這一季的正事做完了。可帶一位少年到茶館聽說書',
    'year1.first.summer_story_short': '可帶少年到茶館聽說書',
    'year1.first.winter_gift_v2': '到店裡做一件手藝，點少年選「送禮」，再推進一季',
    'year1.first.winter_gift_short_v2': '送禮，再推進一季',
    'year1.first.enroll.name': '六選一入學',
    'year1.first.enroll.action': '選一位少年送進學府',
    'year1.first.enroll.toast': '入學了',
};

/** 包一層 t：第一年的鍵缺字時回中文後備 */
export function withFirstYearZh(t: (key: string, ...args: string[]) => string): (key: string, ...args: string[]) => string {
    return (key, ...args) => {
        const text = t(key, ...args);
        return text === key ? FIRST_YEAR_ZH[key] ?? text : text;
    };
}
