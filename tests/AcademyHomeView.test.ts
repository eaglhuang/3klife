/**
 * AcademyHomeView.test.ts — 修業主畫面羊皮紙版（PROG-2-11370 施工卡 B＋C）
 *
 * 1. 本檔 zh-TW 預設的 ui.academy.ux.* 鍵四語系都有，佔位符個數一致
 * 2. 回合進度條比例、結算時下一回合鈕字
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { ACADEMY_HOME_FALLBACK_ZH_TW, academyHomeView } from '../assets/scripts/ui/core/AcademyHomeView';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
const readJson = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;

const snap = { energy: 60, energyMax: 100, childAge: 16, currentTurn: 9, stats: {} } as unknown as AcademyStateSnapshot;
const input = (mode: 'idle' | 'settling') => ({
    snapshot: snap, childName: '趙統', academyId: AcademyId.YINGCHUAN, turnShown: 9, mode,
    moodLabels: { EXCELLENT: '絕佳', GOOD: '良好', NORMAL: '普通', LOW: '低落' },
});

export function createAcademyHomeViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyHomeView (學府主畫面羊皮紙版 PROG-2-11370)');
    suite.test('回合進度條＝回合/36；結算中按鈕字為下一回合，閒置時不覆寫', () => {
        const settling = academyHomeView(input('settling'), (k) => k);
        assert.equals(9 / 36, settling.fills.acTurnFill);
        assert.equals('下一回合', settling.texts.acConfirmLabel);
        assert.equals('精力 60 / 100', settling.texts.acSessEnergy);
        assert.equals('16 歲 ・ 學府學子', settling.texts.acStudentAge);
        assert.isTrue(academyHomeView(input('idle'), (k) => k).texts.acConfirmLabel === undefined);
    });

    suite.test('語系：zh-TW 預設鍵四語系都有，佔位符個數一致', () => {
        const problems: string[] = [];
        const holders = (s: string): number => (s.match(/\{\d+\}/g) ?? []).length;
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const bundle = readJson<Record<string, string>>(`assets/resources/i18n/${lang}.json`);
            for (const [key, zh] of Object.entries(ACADEMY_HOME_FALLBACK_ZH_TW)) {
                if (typeof bundle[key] !== 'string' || bundle[key] === '') problems.push(`${lang}缺${key}`);
                else if (holders(bundle[key]) !== holders(zh)) problems.push(`${lang}佔位符${key}`);
            }
        }
        assert.equals('', problems.join(';'));
    });

    return suite;
}
