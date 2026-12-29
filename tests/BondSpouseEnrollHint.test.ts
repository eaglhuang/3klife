/**
 * BondSpouseEnrollHint.test.ts — 結緣提親成功但未納入家眷時，結果頁主句要依原因區分（r46-d / r47）
 *
 * 名額已滿（cap-reached）才說「家裡現在住不下」；好感不足（affinity-low）改說好感句；
 * 其餘（不符資格、重複、無設定）維持既有主句，不改。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { bondSpouseSuccessLine, BOND_SPOUSE_AFFINITY_LINE_KEY } from '../assets/scripts/core/life/BondSpouseEnrollHint';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
const tr = (key: string, fallback: string, ...args: string[]): string => `[${key}]${args.reduce((s, v, i) => s.replace(`{${i}}`, v), fallback)}`;
const ROOM_LINE = '家裡現在住不下，改天再說吧。';

export function createBondSpouseEnrollHintSuite(): TestSuite {
    const suite = new TestSuite('BondSpouseEnrollHint (結緣提親主句依原因區分)');

    suite.test('好感不足：主句改說只講好感的一句（新鍵 _r47），不含「家族名額」「住不下」', () => {
        const line = bondSpouseSuccessLine('affinity-low', '小芳', tr, ROOM_LINE);
        assert.isTrue(line.startsWith(`[${BOND_SPOUSE_AFFINITY_LINE_KEY}]`), line);
        assert.isTrue(line.includes('小芳'), line);
        assert.isTrue(line.includes('好感還不夠'), line);
        assert.isFalse(line.includes('家族名額'), `好感不足主句不得提家族名額：${line}`);
        assert.isFalse(line.includes('住不下'), line);
    });

    suite.test('名額已滿：主句仍為「家裡現在住不下」', () => {
        const line = bondSpouseSuccessLine('cap-reached', '小芳', tr, ROOM_LINE);
        assert.isTrue(line.includes('住不下'), line);
        assert.equals(ROOM_LINE, line);
    });

    suite.test('不符資格、重複、無設定：維持既有主句，不改', () => {
        for (const reason of ['not-eligible', 'duplicate', 'no-config']) {
            assert.equals(ROOM_LINE, bondSpouseSuccessLine(reason, '小芳', tr, ROOM_LINE), reason);
        }
    });

    suite.test('成功納入（無原因）：維持既有主句', () => {
        assert.equals(ROOM_LINE, bondSpouseSuccessLine(undefined, '小芳', tr, ROOM_LINE));
    });

    suite.test('LifeProtoScene 接線：提親結果主句經 bondSpouseSuccessLine 依 enroll 原因決定', () => {
        const src = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(src.includes('session.enrollBondSpouse(realId)'));
        assert.isTrue(src.includes('bondSpouseSuccessLine('));
    });

    return suite;
}
