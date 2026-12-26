/**
 * 流亡君主的地圖標記位置（PROG-2-12301）：每位流亡君主標在所在州的第一座城；州內無城不標。
 */
import { assert, TestSuite } from '../TestRunner';
import { exileNotesOf, exiledMarksOf } from '../../assets/scripts/core/world/ExiledMarks';

export function createExiledMarksSuite(): TestSuite {
    const suite = new TestSuite('ExiledMarks');

    suite.test('流亡君主標在所在州的第一座城（依城表順序）', () => {
        const cities = [
            { id: 'xu_a', province: 'xu' },
            { id: 'xu_b', province: 'xu' },
            { id: 'yan_a', province: 'yan' },
        ];
        const marks = exiledMarksOf([{ nationId: 'shu', seatProvince: 'xu' }], cities);
        assert.equals(1, marks.length);
        assert.equals('shu', marks[0].nationId);
        assert.equals('xu_a', marks[0].cityId);
    });

    suite.test('所在州沒有城就不標；多位流亡君主各自標在自己的州', () => {
        const cities = [{ id: 'yan_a', province: 'yan' }];
        const marks = exiledMarksOf(
            [
                { nationId: 'lvbu', seatProvince: 'bing' },
                { nationId: 'wei', seatProvince: 'yan' },
            ],
            cities,
        );
        assert.equals(1, marks.length);
        assert.equals('wei', marks[0].nationId);
        assert.equals('yan_a', marks[0].cityId);
    });

    suite.test('沒有流亡君主時回傳空陣列', () => {
        assert.equals(0, exiledMarksOf([], [{ id: 'yan_a', province: 'yan' }]).length);
    });

    const cities = [
        { id: 'xu_a', province: 'xu', capital: true },
        { id: 'xu_b', province: 'xu' },
        { id: 'yan_a', province: 'yan', capital: true },
    ];
    const shuLord = [{ nationId: 'shu', seatProvince: 'xu' }];

    suite.test('流亡note：原城取所在州的州城（capital）；有投靠紀錄才給', () => {
        const notes = exileNotesOf(shuLord, cities, { shu: 'wei' });
        assert.equals(1, notes.length);
        assert.equals('xu_a', notes[0].originCityId);
        assert.equals('wei', notes[0].pledgeNationId);
    });

    suite.test('流亡note：沒有投靠紀錄就不顯示（不猜、不給預設）', () => {
        assert.equals(0, exileNotesOf(shuLord, cities, {}).length);
        assert.equals(0, exileNotesOf(shuLord, cities, { shu: '' }).length);
        assert.equals(0, exileNotesOf(shuLord, cities, { shu: 'shu' }).length);
    });

    suite.test('流亡note：查不到原城（州內無州城、或多於一座）就不顯示', () => {
        assert.equals(0, exileNotesOf(shuLord, [{ id: 'xu_b', province: 'xu' }], { shu: 'wei' }).length);
        const two = [{ id: 'xu_a', province: 'xu', capital: true }, { id: 'xu_c', province: 'xu', capital: true }];
        assert.equals(0, exileNotesOf(shuLord, two, { shu: 'wei' }).length);
    });

    return suite;
}
