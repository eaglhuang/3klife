// @spec-source → 太守府新畫面（PROG-2-12409）
/** GovernorHallText — 太守府新畫面的繁中備援表；正式文字以四語系檔為準，申請檔 i18n-requests/PROG-2-12409.json 與此同值。 */
import { uxText, type UxLookup, type UxT } from './UxText';

/** 翻譯申請中（i18n-requests/troop-cap-1226e.json）：併入語系檔前先用中文 */
const GOVERNOR_HALL_PENDING_ZH = {
    'ui.governor.ux.troops_cap_gain': '兵源上限 +{0}',
    'ui.governor.ux.troops_cap': '兵源上限',
} as const;

export const GOVERNOR_HALL_TEXT = {
    'life.panel.backToLobby': '回大廳',
    'ui.governor.title': '太守府',
    'ui.domestic.res.gold': '黃金',
    'ui.domestic.res.food': '糧草',
    'ui.governor.ux.level': '第 {0} 級',
    'ui.governor.ux.population': '人口',
    'ui.governor.ux.population_max': '最多 {0}',
    'ui.governor.ux.morale': '民心',
    'ui.governor.ux.morale_up': '超過 {0}，人口會變多',
    'ui.governor.ux.morale_full': '人口已經滿了',
    'ui.governor.ux.morale_same': '超過 {0} 人口才會多',
    'ui.governor.ux.morale_down': '低於 {0}，人口會變少',
    'ui.governor.ux.income': '這一季進來多少',
    'ui.governor.ux.gold_none': '這一季還沒做商業',
    'ui.governor.ux.gold_other': '這一季做了別的內政',
    'ui.governor.ux.gold_done': '做商業 {0}，已經拿到',
    'ui.governor.ux.gold_done_bonus': '做商業 {0}，已經拿到；人多再加 {1}，換季才給',
    'ui.governor.ux.food_base': '固定 {0}',
    'ui.governor.ux.food_bonus': '固定 {0}，人多再加 {1}',
    'ui.governor.ux.troops': '城裡的兵',
    'ui.governor.ux.troops_wait': '每季補 {0}，再 {1} 季就滿',
    'ui.governor.ux.troops_full': '已經滿了',
    'ui.governor.ux.troops_stop': '現在補不了兵',
    'ui.governor.ux.next': '升到第 {0} 級會怎樣',
    'ui.governor.ux.max': '已經是最高級',
    'ui.governor.ux.slots': '內政一次能做',
    'ui.governor.ux.slots_value': '{0} 件',
    'ui.governor.ux.population_cap': '人口最多',
    ...GOVERNOR_HALL_PENDING_ZH,
    'ui.governor.ux.to': '變成',
    'ui.governor.ux.when': '這一季過完才會升級。',
    'ui.governor.ux.cost': '黃金 {0}、糧草 {1}',
    'ui.governor.ux.need': '升級要黃金 {0}、糧草 {1}。',
    'ui.governor.ux.short': '{0}還差 {1}。',
    'ui.governor.ux.short_both': '黃金還差 {0}，糧草還差 {1}。',
    'ui.governor.ux.upgrade': '升到第 {0} 級',
    'ui.governor.ux.go_campaign': '出兵征伐拿黃金',
    'ui.governor.ux.go_campaign_sub': '打贏一場至少 500 黃金',
    'ui.governor.ux.go_farming': '去內政種田',
    'ui.governor.ux.go_farming_sub': '做了就有糧草',
    'ui.governor.ux.pending1': '已經在準備了。',
    'ui.governor.ux.pending2': '這一季過完，就升到第 {0} 級。',
    'ui.governor.ux.confirm': '太守府要升到第 {0} 級？',
    'ui.governor.ux.confirm1': '花掉黃金 {0}、糧草 {1}。',
    'ui.governor.ux.confirm2': '這一季過完就升級。',
    'ui.governor.ux.no': '先不要',
    'ui.governor.ux.yes': '升級',
} as const;

export type GovernorHallKey = keyof typeof GOVERNOR_HALL_TEXT;
export type GovernorHallT = UxT<GovernorHallKey>;
export const governorHallText = (lookup?: UxLookup): GovernorHallT => uxText(GOVERNOR_HALL_TEXT, lookup);
