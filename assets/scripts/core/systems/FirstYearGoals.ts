/**
 * FirstYearGoals — 第一年新流程的首年目標表與中文後備（純邏輯，不依賴 cc）
 *
 * 沿用原六項的 id、獎勵銀兩與 bundle（存檔只記 id，不加欄位），只換順序、完成條件與文字：
 * 春夏先學手藝、打工幫街坊，秋季黃巾關出現後才輪到打仗。只有新流程存檔會拿到這張表（GameSession.year1GoalTable）。
 */
import type { Year1GoalDef, Year1GoalTable } from './Year1Goals';

/** 秋季黃巾劇情關（encounters.json 帶 firstYearStory 的那一關）；「守住城外」只認它 */
export const FIRST_YEAR_STORY_STAGE_ID = 'yellow-turban-outskirts';

/** 四季 1～4 的秋：黃巾關從這一季起出現 */
const AUTUMN = 3;

/** season＝遊戲目前季節；秋季前「打仗」那一步不給前往鈕，也不叫人出征 */
export function firstYearGoalTable(base: Year1GoalTable, season: number): Year1GoalTable {
    const of = (id: string): Year1GoalDef => {
        const goal = base.goals.find((g) => g.id === id);
        if (!goal) throw new Error(`[FirstYearGoals] year1-goals.json 缺少 ${id}`);
        return goal;
    };
    const autumn = season >= AUTUMN;
    const learn = of('y1_first_talk');
    const work = of('y1_first_affairs');
    const battle = of('y1_first_battle');
    const goals: Year1GoalDef[] = [
        {
            ...learn, order: 1, season: 1, trigger: { type: 'learn-skill' }, nextAction: 'street',
            // 這時還沒有孩子：原本的親子好感不給
            reward: { silver: learn.reward.silver, bundleId: learn.reward.bundleId },
            nameKey: 'year1.first.learn.name', actionKey: 'year1.first.learn.action', toastKey: 'year1.first.learn.toast',
        },
        {
            ...work, order: 2, season: 2, trigger: { type: 'help-neighbor' }, nextAction: 'street',
            nameKey: 'year1.first.work.name', actionKey: 'year1.first.work.action', toastKey: 'year1.first.work.toast',
        },
        {
            ...battle, order: 3, season: AUTUMN, trigger: { type: 'story-win' }, nextAction: autumn ? 'battle' : undefined,
            nameKey: 'year1.first.defend.name',
            actionKey: autumn ? 'year1.first.defend.action' : 'year1.first.defend.wait',
            toastKey: 'year1.first.defend.toast',
        },
        { ...of('y1_first_recruit'), order: 4, season: AUTUMN },
        { ...of('y1_first_spouse'), order: 5, season: 4 },
        of('y1_top3_sprint'),
    ];
    return { ...base, goals };
}

export const FIRST_YEAR_ZH: Readonly<Record<string, string>> = {
    'year1.first.learn.name': '學一門手藝',
    'year1.first.learn.action': '出去逛逛，到店裡學一次手藝',
    'year1.first.learn.toast': '學到手了！街坊看你的眼神不一樣了。',
    'year1.first.work.name': '幫街坊一把',
    'year1.first.work.action': '換季後到店裡打一次工幫街坊',
    'year1.first.work.toast': '幫上忙了！街坊記住你這張臉了。',
    'year1.first.defend.name': '守住城外',
    'year1.first.defend.wait': '秋天黃巾會來，先在街坊站穩腳步',
    'year1.first.defend.action': '黃巾來了，打贏城外這一仗',
    'year1.first.defend.toast': '守住了！街坊大娘的菜籃保住了。',
};

/** 包一層 t：第一年的鍵缺字時回中文後備 */
export function withFirstYearZh(t: (key: string, ...args: string[]) => string): (key: string, ...args: string[]) => string {
    return (key, ...args) => {
        const text = t(key, ...args);
        return text === key ? FIRST_YEAR_ZH[key] ?? text : text;
    };
}
