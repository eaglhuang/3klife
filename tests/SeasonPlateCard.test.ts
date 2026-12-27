import { TestSuite } from './TestRunner';
import { seasonPlateCard } from '../assets/scripts/ui/core/SeasonPlateCardModel';

const zh = (_key: string, zhTW: string, ...args: string[]): string => args.reduce((out, arg, i) => out.split(`{${i}}`).join(arg), zhTW);
/** 模擬 I18nSystem.tr：查不到時用第二個參數；SeasonTexts 的查表傳鍵名當第二個參數 */
const tr = zh;

export function createSeasonPlateCardSuite(): TestSuite {
    const suite = new TestSuite('大廳季節牌小卡');
    suite.test('冬季寫本季效果與季數倒數', () => {
        const card = seasonPlateCard({ time: { currentYear: 2, currentSeason: 4 }, countdown: null, travel: { targetId: 'x', remainingTurns: 3 }, now: 0, leadGeneralId: 'zhao-yun' }, tr);
        for (const want of ['本季效果：', '趕路 +1 回合', '趕路還要 3 季']) if (!card.line.includes(want)) throw new Error(`少了「${want}」：${card.line}`);
        if (card.heading !== '第 2 年 4 季') throw new Error(card.heading);
        if (card.textOnly !== 1) throw new Error('應只有一顆關閉鈕');
    });
    suite.test('依時間的開場趕路顯示剩餘時間', () => {
        const card = seasonPlateCard({ time: { currentYear: 1, currentSeason: 1 }, countdown: { targetId: 'x', startTimestamp: 0, finishTimestamp: 125000, canAccelerate: false, accelerated: false }, travel: null, now: 0, leadGeneralId: null }, tr);
        if (!card.line.includes('趕路倒數 02:05')) throw new Error(card.line);
    });
    suite.test('沒有趕路時照實寫', () => {
        const card = seasonPlateCard({ time: { currentYear: 1, currentSeason: 1 }, countdown: null, travel: null, now: 0, leadGeneralId: null }, tr);
        if (!card.line.includes('本季無特殊效果') || !card.line.includes('目前沒有人在趕路')) throw new Error(card.line);
    });
    return suite;
}
