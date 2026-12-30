/**
 * AcademyStatDelta.test.ts — 訓練後五維「+N」與截斷文字的純邏輯測試（不依賴 cc）
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_STAT_DELTA_CAP_ZH,
    ACADEMY_STAT_DELTA_HOLD_SEC,
    AcademyStatDeltaBoard,
    academyStatDeltaCapOf,
    academyStatDeltaCapText,
    academyStatDeltaRows,
} from '../assets/scripts/core/systems/nurture/AcademyStatDelta';
import type { IAcademyTrainFx } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import type { AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

type Stats = Record<AcademyStatKey, number>;
const BEFORE: Stats = { str: 100, lea: 80, int: 60, pol: 40, cha: 20 };

function fxOf(stat: AcademyStatKey, challengeCapped?: 'aptitude' | 'stat'): IAcademyTrainFx {
    const fx = {
        stat,
        gain: 0,
        rainbow: false,
        rainbowCount: 0,
        mentorIds: [],
        failed: false,
        setback: false,
        bonusPct: 0,
        bondChanges: [],
        resonance: false,
    } as unknown as IAcademyTrainFx;
    if (challengeCapped) fx.challengeCapped = challengeCapped;
    return fx;
}

export function createAcademyStatDeltaSuite(): TestSuite {
    const suite = new TestSuite('AcademyStatDelta');

    suite.test('(a) N = after - before，只顯示增加的屬性', () => {
        const after: Stats = { str: 112, lea: 80, int: 60, pol: 45, cha: 20 };
        const rows = academyStatDeltaRows(BEFORE, after, fxOf('str'));
        const byStat = (k: AcademyStatKey) => rows.find((r) => r.stat === k)!;
        assert.equals(12, byStat('str').delta, '力 N = 112 - 100');
        assert.isTrue(byStat('str').visible, '力 增加要顯示');
        assert.equals(5, byStat('pol').delta, '政 N = 45 - 40');
        assert.isTrue(byStat('pol').visible, '政 增加要顯示');
        assert.isFalse(byStat('lea').visible, '統 沒變不顯示');
        assert.isFalse(byStat('int').visible, '智 沒變不顯示');
        assert.isFalse(byStat('cha').visible, '魅 沒變不顯示');
    });

    suite.test('(a) 減少的屬性不顯示（只有正增量）', () => {
        const after: Stats = { str: 90, lea: 80, int: 60, pol: 40, cha: 20 };
        const rows = academyStatDeltaRows(BEFORE, after, fxOf('str'));
        assert.isTrue(rows.every((r) => !r.visible), '全部不增加就全部隱藏');
        assert.equals(0, rows.reduce((n, r) => n + r.delta, 0), '隱藏列的 N 為 0');
    });

    suite.test('(a) 板子 show 的文字就是 +N，數值等於真實前後差', () => {
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, { ...BEFORE, int: 67 }, fxOf('int'));
        const int = board.slots.find((s) => s.stat === 'int')!;
        assert.isTrue(int.visible, '智 要顯示');
        assert.equals('+7', int.deltaText, '文字為 +7');
        assert.isFalse(board.slots.find((s) => s.stat === 'str')!.visible, '力 不顯示');
    });

    suite.test('(b) 「已達適性上限」只在 signal aptitude 時出現', () => {
        const after: Stats = { ...BEFORE, str: 110 };
        const rows = academyStatDeltaRows(BEFORE, after, fxOf('str', 'aptitude'));
        assert.equals('aptitude', rows.find((r) => r.stat === 'str')!.cap, '力 截斷種類 aptitude');
        assert.equals('已達適性上限', academyStatDeltaCapText('aptitude'), '適性文字');
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, after, fxOf('str', 'aptitude'));
        assert.equals('已達適性上限', board.slots.find((s) => s.stat === 'str')!.capText, '板子顯示適性文字');
    });

    suite.test('(b) 「屬性已滿」只在 signal stat 時出現', () => {
        const after: Stats = { ...BEFORE, lea: 85 };
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, after, fxOf('lea', 'stat'));
        const lea = board.slots.find((s) => s.stat === 'lea')!;
        assert.equals('屬性已滿', lea.capText, '板子顯示屬性已滿');
        assert.equals('stat', lea.cap, '截斷種類 stat');
    });

    suite.test('(b) 截斷只套用在本次訓練的屬性，其他列不帶截斷文字', () => {
        assert.equals(null, academyStatDeltaCapOf(fxOf('str', 'stat'), 'lea'), '非本次屬性不帶截斷');
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, { ...BEFORE, str: 110, lea: 83 }, fxOf('str', 'aptitude'));
        assert.equals('', board.slots.find((s) => s.stat === 'lea')!.capText, '統 沒有截斷文字');
    });

    suite.test('(b) 同時截斷時只顯示「屬性已滿」（stat 優先）', () => {
        // 訊號欄位只會帶一個值；若兩種條件同時成立，以「屬性已滿」為準
        const cap = academyStatDeltaCapOf(fxOf('str', 'stat'), 'str');
        assert.equals('stat', cap, '同時成立時取 stat');
        assert.equals('屬性已滿', academyStatDeltaCapText(cap), '只顯示屬性已滿');
        assert.isTrue(academyStatDeltaCapText(cap) !== '已達適性上限', '不顯示適性文字');
    });

    suite.test('(c) 沒有 signal 就沒有截斷文字', () => {
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, { ...BEFORE, str: 120 }, fxOf('str'));
        const str = board.slots.find((s) => s.stat === 'str')!;
        assert.isTrue(str.visible, '仍顯示 +N');
        assert.equals('', str.capText, '沒有截斷文字');
        assert.equals(null, str.cap, '沒有截斷種類');
        board.show(BEFORE, { ...BEFORE, str: 120 }, null);
        assert.equals('', board.slots.find((s) => s.stat === 'str')!.capText, 'fx 為 null 也沒有截斷文字');
    });

    suite.test('(c) 語系表沒有該 key 時用繁中後備；有譯文就用譯文', () => {
        assert.equals(ACADEMY_STAT_DELTA_CAP_ZH.aptitude, academyStatDeltaCapText('aptitude', (k) => k), '缺譯用後備');
        assert.equals('Aptitude cap', academyStatDeltaCapText('aptitude', (k) => (k.endsWith('cap_aptitude') ? 'Aptitude cap' : k)), '有譯文用譯文');
    });

    suite.test('(c) 隱藏後不殘留截斷文字', () => {
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, { ...BEFORE, str: 110 }, fxOf('str', 'stat'));
        board.hide();
        assert.isTrue(board.slots.every((s) => !s.visible && s.capText === '' && s.deltaText === ''), '全部清空');
    });

    suite.test('(d) 重用：連續多次訓練都改同一組槽位物件，不新建', () => {
        const board = new AcademyStatDeltaBoard();
        const slotsRef = board.slots;
        const firstRefs = board.slots.slice();
        for (let i = 0; i < 20; i++) {
            board.show(BEFORE, { ...BEFORE, str: 100 + i + 1 }, fxOf('str', i % 2 === 0 ? 'aptitude' : undefined));
        }
        assert.isTrue(board.slots === slotsRef, '陣列參照不變');
        assert.equals(5, board.slots.length, '固定五個槽位');
        for (let i = 0; i < 5; i++) assert.isTrue(board.slots[i] === firstRefs[i], `槽位 ${i} 物件參照不變`);
        assert.equals('+20', board.slots.find((s) => s.stat === 'str')!.deltaText, '最後一次的值');
    });

    suite.test('(d) 下一次訓練立即覆蓋上一次（不等倒數）', () => {
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, { ...BEFORE, str: 110 }, fxOf('str', 'aptitude'));
        board.tick(0.3);
        board.show(BEFORE, { ...BEFORE, cha: 25 }, fxOf('cha'));
        const str = board.slots.find((s) => s.stat === 'str')!;
        const cha = board.slots.find((s) => s.stat === 'cha')!;
        assert.isFalse(str.visible, '舊的力被立即隱藏');
        assert.equals('', str.capText, '舊的截斷文字被清掉');
        assert.isTrue(cha.visible && cha.deltaText === '+5', '新的魅顯示 +5');
        assert.isTrue(board.showing, '重新倒數');
    });

    suite.test('(d) 倒數 1.2 秒後自動隱藏，tick 在隱藏那一刻回傳 true', () => {
        assert.equals(1.2, ACADEMY_STAT_DELTA_HOLD_SEC, '預設 1.2 秒');
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, { ...BEFORE, str: 110 }, fxOf('str'));
        assert.isFalse(board.tick(0.5), '0.5 秒還沒隱藏');
        assert.isFalse(board.tick(0.5), '1.0 秒還沒隱藏');
        assert.isTrue(board.tick(0.3), '1.3 秒隱藏');
        assert.isFalse(board.slots.find((s) => s.stat === 'str')!.visible, '已隱藏');
        assert.isFalse(board.tick(1), '隱藏後 tick 不再回報');
    });

    suite.test('沒有任何正增量時不進入倒數', () => {
        const board = new AcademyStatDeltaBoard();
        board.show(BEFORE, BEFORE, fxOf('str'));
        assert.isFalse(board.showing, '不倒數');
        assert.isFalse(board.tick(2), '不回報隱藏');
    });

    return suite;
}
