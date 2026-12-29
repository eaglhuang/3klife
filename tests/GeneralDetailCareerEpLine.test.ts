import { TestSuite, assert } from './TestRunner';
import { careerEpLineText } from '../assets/scripts/ui/general-detail/GeneralDetailModel';
import { generalDetailText, type GeneralDetailTextId } from '../assets/scripts/ui/general-detail/GeneralDetailUxText';

const t = (id: GeneralDetailTextId, ...args: Array<string | number>): string => generalDetailText(undefined, id, ...args);

export function createGeneralDetailCareerEpLineSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailCareerEpLine');

    suite.test('藍底能力頁有功業 n／100 一行（ep=37）', () => {
        const line = careerEpLineText(37, t);
        assert.isTrue(line.includes('功業 37／100'), `實際為「${line}」`);
    });

    suite.test('ep 缺值時不畫功業行', () => {
        const line = careerEpLineText(undefined, t);
        assert.isFalse(line.includes('功業'), `實際為「${line}」`);
    });

    return suite;
}
