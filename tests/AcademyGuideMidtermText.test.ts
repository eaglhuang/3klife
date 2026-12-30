/**
 * 學府「期中考」導覽文案的回合數必須與實際期中回合（ACADEMY_MIDTERM_TURN）一致。
 * 三語（zh-TW／zh-CN／ja）的 academy.guide.midterm.body 都要檢查，避免又寫成舊的第十二回合。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_MIDTERM_TURN } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
// en.json 被 PR #3972 佔用，本卡跳過 en；en 的期中文案待 #3972 合併後另補。
const LANGS = ['zh-TW', 'zh-CN', 'ja'] as const;
const KEY = 'academy.guide.midterm.body';
const OLD_TURN_WORDS = ['十二', 'twelve', '12'];

function loadBody(lang: string): string {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${lang}.json`), 'utf8')) as Record<string, string>;
    return json[KEY];
}

export function createAcademyGuideMidtermTextSuite(): TestSuite {
    const suite = new TestSuite('學府期中考導覽文案回合數');

    suite.test('四語系 academy.guide.midterm.body 都寫實際期中回合（18）', () => {
        for (const lang of LANGS) {
            const body = loadBody(lang);
            assert.isTrue(typeof body === 'string' && body.length > 0, `${lang} 缺 ${KEY}`);
            assert.isTrue(body.indexOf(String(ACADEMY_MIDTERM_TURN)) >= 0, `${lang} 應含回合 ${ACADEMY_MIDTERM_TURN}：${body}`);
        }
    });

    suite.test('四語系期中說明不再出現舊的第十二回合', () => {
        for (const lang of LANGS) {
            const body = loadBody(lang);
            for (const old of OLD_TURN_WORDS) {
                if (old === '12') {
                    assert.isTrue(body.indexOf('12') < 0, `${lang} 不應再含 12：${body}`);
                } else {
                    assert.isTrue(body.indexOf(old) < 0, `${lang} 不應再含 ${old}：${body}`);
                }
            }
        }
    });

    return suite;
}
