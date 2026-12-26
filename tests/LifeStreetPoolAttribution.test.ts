/**
 * LifeStreetPoolAttribution — 大街訪客池的每位武將都查得到歸屬（名冊／親屬／明確在野），不上街名單不進池
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')) as T;

/** 查不到歸屬、已知待定的人（不自編歸屬；見 docs/reports/unknown-faction-list.md）。新增待定者要在這裡明列。 */
const KNOWN_UNATTRIBUTED: readonly string[] = ['zou-shi'];

/** 不上街名單：不可出現在訪客池 */
const NO_STREET: readonly string[] = ['tang-ji', 'zhang-ning', 'cai-yan'];

export function createLifeStreetPoolAttributionSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetPoolAttribution（訪客池歸屬與不上街名單）');
    const pool = read<{ ids: string[] }>('life-street-visitor-pool.json').ids;
    const rosters = read<{ nations: Record<string, { generals: string[] }> }>('rival-rosters.json').nations;
    const kin = read<{ members: Record<string, { nation: string }> }>('life-city-kin.json').members;

    suite.test('訪客池每位武將都查得到歸屬（名冊或親屬）；查不到的只有已列明的待定者', () => {
        const rostered = new Set<string>();
        Object.keys(rosters).forEach((k) => rosters[k].generals.forEach((id) => rostered.add(id)));
        const unattributed = pool.filter((id) => !rostered.has(id) && !Object.prototype.hasOwnProperty.call(kin, id));
        assert.equals(KNOWN_UNATTRIBUTED.join(), unattributed.join(), `查不到歸屬：${unattributed.join('、')}`);
    });

    suite.test('不上街名單（唐姬、張寧、蔡琰）不出現在訪客池', () => {
        NO_STREET.forEach((id) => assert.equals(false, pool.indexOf(id) >= 0, id));
    });

    suite.test('夏侯氏歸魏（親屬表），且在池子裡', () => {
        assert.equals('wei', kin['xiahou-shi'] ? kin['xiahou-shi'].nation : '');
        assert.equals(true, pool.indexOf('xiahou-shi') >= 0);
    });

    return suite;
}
