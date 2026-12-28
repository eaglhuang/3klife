/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * FirstYearMarkerOnly.test.ts — 新流程只看存檔標記 firstYearRework：沒有標記一律舊流程（照常出戰），
 * 六少年開局寫入標記，存讀後仍在。
 */
import { assert, TestSuite } from './TestRunner';
import { newGame, readJson, withFlag } from './FirstYearSpringStreet.test';

const ADULT = 'guan-yu';
const adult = (): any => (readJson('generals') as any[]).find((g) => g.id === ADULT);
const flagged = (g: any): boolean => !!g.hiddenFlags?.includes('needs-academy');

/** 只保留前兩位待入學少年，其餘清掉待入學旗標 */
const keepTwoFlagged = (roster: any[]): any[] => {
    let kept = 0;
    return roster.map((g) => (flagged(g) && ++kept > 2 ? { ...g, hiddenFlags: [] } : g));
};

/** 拿掉標記的舊檔：名冊照指定方式處理，再加一位成年武將供出戰 */
function oldSnapshot(snap: any, roster: (r: any[]) => any[], extra: object = {}): any {
    const { firstYearRework: _drop, ...rest } = snap;
    return { ...rest, ...extra, roster: [...roster(rest.roster), adult()] };
}

export function createFirstYearMarkerSuite(): TestSuite {
    const suite = new TestSuite('FirstYearMarkerOnly');
    const canSortie = async (session: any): Promise<void> => {
        assert.isTrue(await session.setLeadGeneral(ADULT), '舊流程可出戰');
    };

    suite.test('(a) 舊檔無標記、有名冊 → 舊流程、可出戰', () => withFlag(true, async () => {
        const session = await newGame();
        await session.applySnapshot(oldSnapshot(session.createSnapshot(), (r) => r));
        assert.isFalse(session.isReworkSave());
        assert.equals(undefined, session.createSnapshot().firstYearRework);
        await canSortie(session);
    }));

    suite.test('(b) 舊檔無標記、兩位少年待入學 → 舊流程、可出戰', () => withFlag(true, async () => {
        const session = await newGame();
        await session.applySnapshot(oldSnapshot(session.createSnapshot(), keepTwoFlagged));
        assert.equals(2, session.roster.filter(flagged).length, '前提：兩位待入學');
        assert.isFalse(session.isReworkSave());
        assert.equals(undefined, session.createSnapshot().firstYearRework);
        await canSortie(session);
    }));

    suite.test('(c) 舊檔無標記、名冊空、已到第 2 年 → 舊流程、可出戰', () => withFlag(true, async () => {
        const session = await newGame();
        const snap = session.createSnapshot() as any;
        await session.applySnapshot(oldSnapshot(snap, () => [], { gameTime: { ...snap.gameTime, currentYear: 2 } }));
        assert.equals(2, session.gameTime.currentYear, '前提：已到第 2 年');
        assert.isFalse(session.isReworkSave());
        await canSortie(session);
    }));

    suite.test('(d) 全新開局 → 新流程，存檔帶標記', () => withFlag(true, async () => {
        const session = await newGame();
        assert.isTrue(session.isReworkSave());
        assert.equals(true, session.createSnapshot().firstYearRework);
    }));

    suite.test('(e) 新流程存讀後標記仍在，且仍是新流程', () => withFlag(true, async () => {
        const session = await newGame();
        const saved = session.createSnapshot() as any;
        await session.applySnapshot(saved);
        assert.isTrue(session.isReworkSave());
        assert.equals(true, session.createSnapshot().firstYearRework);
        await session.applySnapshot({ ...saved, roster: saved.roster.map((g: any) => ({ ...g, hiddenFlags: [] })) });
        assert.isTrue(session.isReworkSave());
        assert.equals(true, session.createSnapshot().firstYearRework);
    }));

    return suite;
}
