/**
 * LifeVenueCommand.test.ts — 抓放指派武將去店家（PROG-2-12617）
 */
import { assert, TestSuite } from './TestRunner';
import { LifeVenueCommandBook } from '../assets/scripts/ui/life/LifeVenueCommand';

export function createLifeVenueCommandSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueCommand（玩家指派去店家）');

    suite.test('沒下指令時沒有指派', () => {
        assert.equals(null, new LifeVenueCommandBook().venueOf('liu_bei'));
    });

    suite.test('各人分開記；後下的指令蓋掉前一個', () => {
        const book = new LifeVenueCommandBook();
        book.assign('liu_bei', 'mkt_tavern');
        book.assign('cao_cao', 'mkt_inn');
        book.assign('liu_bei', 'mkt_bath');
        assert.equals('mkt_bath', book.venueOf('liu_bei'));
        assert.equals('mkt_inn', book.venueOf('cao_cao'));
    });

    suite.test('進入下一時段：指令全部到期', () => {
        const book = new LifeVenueCommandBook();
        book.assign('liu_bei', 'mkt_tavern');
        book.clear();
        assert.equals(null, book.venueOf('liu_bei'));
    });

    return suite;
}
