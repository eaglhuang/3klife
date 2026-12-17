// @spec-source → 年終典禮三頁（PROG-2-12406）
/**
 * YearEndModel — 把年度帳本與名冊整理成三頁要顯示的內容（純資料，不發獎、不改任何數值）。
 * 帳本沒有記的（打工次數、外出休息、今年勝場）不編數字。
 * Unity 對照：Presenter 把 Model 轉成 ViewModel 的那一層。
 */
import { DOMESTIC_TASK_OUTPUT, type DomesticResource, type DomesticTaskId } from '../../core/systems/DomesticTasks';
import { winnerSpeechKey } from '../../core/systems/YearEndCeremonyPodium';
import { academyScoreOfGrades } from '../../core/systems/YearEndRankingService';
import lotsRaw from '../../../resources/data/antigravity-1217/wish-slips.json';
import type { YearEndT, YearEndTextKey } from './YearEndText';

export interface YearEndPerson { id: string; name: string; graduationRating?: string; graduatedSeason?: number }
export interface YearEndSource {
    people: readonly YearEndPerson[];
    /** 年度帳本的指標（AnnualGeneralLedger.getMetric） */
    metric: (generalId: string, key: string) => number;
    totalSeasons: number;
    /** 回顧頁站在左邊的人 */
    heroId: string;
    year: number;
}

export interface YearEndRow { icon: string; name: string; note: string; num: string }
export interface YearEndAward { id: string; person: string; title: string; num: string }
export interface YearEndView { heroId: string; rows: YearEndRow[]; say: string; awards: YearEndAward[]; thanks: string }
export interface YearEndLot { grade: string; poem: string[]; say: string }

const ART = 'life/skill-art/popups/';
const count = (n: number): string => Math.round(n).toString();

const GOV_NAME: Readonly<Record<DomesticResource, YearEndTextKey>> = {
    food: 'ui.resource.grain', gold: 'ui.hallMission.report.res.gold', fame: 'mission.proj.res.fame', cityTroops: 'mission.proj.res.troops',
};

/** 內政收成依種類分開加總（帳本的總數把糧草、黃金、名聲、兵力混在一起，沒有單位），多的在前 */
function harvest(src: YearEndSource, people: readonly YearEndPerson[], t: YearEndT): string[] {
    const total = new Map<DomesticResource, number>();
    for (const task of Object.keys(DOMESTIC_TASK_OUTPUT) as DomesticTaskId[]) {
        const { resource } = DOMESTIC_TASK_OUTPUT[task];
        for (const p of people) for (const q of [1, 2, 3, 4]) total.set(resource, (total.get(resource) ?? 0) + src.metric(p.id, `gov.q${q}.${task}`));
    }
    return Array.from(total).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([resource, n]) => `${t(GOV_NAME[resource])} ${count(n)}`);
}

interface Best { person: YearEndPerson; value: number }

/** 最高的那位；同分取名冊前面的；全是 0 回 null */
function bestOf(people: readonly YearEndPerson[], value: (p: YearEndPerson) => number): Best | null {
    let best: Best | null = null;
    for (const person of people) {
        const v = value(person);
        if (v > 0 && v > (best?.value ?? 0)) best = { person, value: v };
    }
    return best;
}

export function yearEndView(src: YearEndSource, t: YearEndT): YearEndView {
    const metric = (key: string) => (p: YearEndPerson): number => src.metric(p.id, key);
    const sum = (key: string): number => src.people.reduce((n, p) => n + src.metric(p.id, key), 0);
    const battle = bestOf(src.people, metric('kills.battleCount'));
    const kills = bestOf(src.people, metric('kills.total'));
    const gov = bestOf(src.people, metric('gov.totalOutput'));
    // 近 4 季結業，與 GameSession.yearEndScoreInputs 同一個算法
    const grads = src.people.filter((p) => !!p.graduationRating && typeof p.graduatedSeason === 'number'
        && p.graduatedSeason > src.totalSeasons - 4 && p.graduatedSeason <= src.totalSeasons);
    const scholar = bestOf(grads, (p) => academyScoreOfGrades([p.graduationRating ?? '']));

    const goods = harvest(src, src.people, t);
    const names = grads.slice(0, 2).map((p) => p.name).join('、');
    const rows: YearEndRow[] = [
        {
            icon: `${ART}spear_drill`, name: t('ui.yearEnd.battle'), num: t('ui.yearEnd.battle.num', count(sum('kills.battleCount'))),
            note: battle ? t('ui.yearEnd.battle.top', battle.person.name) : t('ui.yearEnd.battle.none'),
        },
        {
            icon: `${ART}calligraphy`, name: t('ui.yearEnd.school'), num: t('ui.yearEnd.school.num', count(grads.length)),
            note: grads.length === 0 ? t('ui.yearEnd.school.none') : t(grads.length > 2 ? 'ui.yearEnd.school.more' : 'ui.yearEnd.school.who', names),
        },
        {
            icon: `${ART}trading`, name: t('ui.yearEnd.gov'), num: goods[0] ?? '0',
            // 收了不只一種就寫第二多的，只有一種才寫誰最出力
            note: goods.length > 1 ? t(goods.length > 2 ? 'ui.yearEnd.gov.more' : 'ui.yearEnd.gov.also', goods[1]) : gov ? t('ui.yearEnd.gov.top', gov.person.name) : t('ui.yearEnd.gov.none'),
        },
    ];

    const prizes: Array<{ key: 'kills' | 'scholar' | 'gov' | 'battle'; best: Best | null }> = [
        { key: 'kills', best: kills }, { key: 'scholar', best: scholar }, { key: 'gov', best: gov }, { key: 'battle', best: battle },
    ];
    const awards: YearEndAward[] = [];
    for (const { key, best } of prizes) {
        // 一人只上台一次；同一個人包辦時少頒一項，不把獎改發給第二名
        if (!best || awards.length >= 3 || awards.some((a) => a.id === best.person.id)) continue;
        const value = key === 'scholar' ? best.person.graduationRating ?? '' : key === 'gov' ? harvest(src, [best.person], t)[0] ?? '' : count(best.value);
        awards.push({ id: best.person.id, person: best.person.name, title: t(`ui.yearEnd.award.${key}`), num: t(`ui.yearEnd.award.${key}.num`, value) });
    }
    const busy = !!battle || grads.length > 0 || !!gov;
    return {
        heroId: src.heroId, rows, say: t(busy ? 'ui.yearEnd.review.say' : 'ui.yearEnd.review.sayIdle'),
        // 感謝詞沿用典禮既有的第一名感言，每年換一句
        awards, thanks: awards.length > 0 ? t(winnerSpeechKey(1, src.year) as YearEndTextKey, awards[0].person, awards[0].title) : '',
    };
}

/**
 * 籤只有文字、沒有任何加減。40 支籤來自 Antigravity 12/17 v3（資料檔 antigravity-1217/wish-slips.json），
 * 文字存的是鍵；四語系檔缺譯時顯示 YEAR_END_LOT_ZH 的中文。
 */
export const YEAR_END_LOTS: ReadonlyArray<{ grade: string; poem: readonly string[]; say: string }> = lotsRaw.lots;

/** 籤文的繁中備援（翻譯申請檔 i18n-requests/PROG-2-12449.json 與此同值，測試會比對） */
export const YEAR_END_LOT_ZH: Readonly<Record<string, string>> = lotsRaw.zh;

/** 查文字：四語系有就用，沒有（回傳空或原鍵）就顯示中文備援 */
export function yearEndLotLookup(lookup?: (key: string) => string | undefined): (key: string) => string {
    return (key) => {
        const found = lookup?.(key);
        return found && found !== key ? found : YEAR_END_LOT_ZH[key] ?? key;
    };
}

/** roll 為 0～1；沒有籤可抽回 null。lots 存的是文字鍵 */
export function yearEndLot(roll: number, t: (key: string) => string, lots = YEAR_END_LOTS): YearEndLot | null {
    const lot = lots[Math.min(lots.length - 1, Math.max(0, Math.floor(roll * lots.length)))];
    return lot ? { grade: t(lot.grade), poem: lot.poem.map(t), say: t(lot.say) } : null;
}
