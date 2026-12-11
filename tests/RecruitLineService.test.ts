// @spec-source → 武將台詞系統（PROG-2-9964）；招募／升星／初見／外派情境台詞（PROG-2-11247）
/**
 * RecruitLineService.test.ts — 招募情境台詞：資料完整性（235 位武將；招募 3 句、升星 2 句、初見 2 句、外派 2 句）、
 * 四語系武將集合與句數一致、服務行為（路徑、懶載入、語系退回、避開上一句、釋放）。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    RECRUIT_LINE_LOCALES,
    RECRUIT_LINE_SITUATIONS,
    RecruitLineService,
    recruitLinePath,
    type RecruitLineFile,
    type RecruitLineLoader,
    type RecruitLineSituation,
} from '../assets/scripts/core/dialogue/RecruitLineService';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..', 'assets', 'resources', 'data', 'recruit-lines');
const EXPECTED_COUNT: Record<RecruitLineSituation, number> = {
    recruit_intro: 3,
    star_up: 2,
    first_meet_protagonist: 2,
    farewell_short: 2,
};

function readSituationFile(locale: string, situation: string): RecruitLineFile {
    return JSON.parse(fs.readFileSync(path.join(ROOT, locale, `${situation}.json`), 'utf8')) as RecruitLineFile;
}

class FakeLoader implements RecruitLineLoader {
    public readonly loaded: string[] = [];
    public readonly released: string[] = [];
    constructor(private readonly _files: Record<string, RecruitLineFile>) {}
    async load(p: string): Promise<unknown | null> {
        const data = this._files[p];
        if (!data) return null;
        this.loaded.push(p);
        return data;
    }
    release(p: string): void { this.released.push(p); }
}

function seqRandom(values: number[]): () => number {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
}

export function createRecruitLineServiceSuite(): TestSuite {
    const suite = new TestSuite('RecruitLineService (招募情境台詞 PROG-2-11247)');

    suite.test('資料：235 位武將，每個情境句數正確（招募 3、升星 2、初見 2、外派 2）', () => {
        for (const sit of RECRUIT_LINE_SITUATIONS) {
            const file = readSituationFile('zh-TW', sit);
            const ids = Object.keys(file);
            assert.equals(235, ids.length, `${sit} 武將數`);
            for (const gid of ids) {
                const lines = file[gid];
                assert.isTrue(Array.isArray(lines), `${gid}/${sit} 應為陣列`);
                assert.equals(EXPECTED_COUNT[sit], lines.length, `${gid}/${sit} 句數`);
                for (const line of lines) assert.isTrue(typeof line === 'string' && line.trim().length > 0, `${gid}/${sit} 有空句`);
            }
        }
    });

    suite.test('資料：四語系武將集合與每情境句數一致', () => {
        for (const sit of RECRUIT_LINE_SITUATIONS) {
            const base = readSituationFile('zh-TW', sit);
            const baseIds = Object.keys(base).sort();
            for (const locale of RECRUIT_LINE_LOCALES) {
                const file = readSituationFile(locale, sit);
                assert.equals(baseIds.join(','), Object.keys(file).sort().join(','), `${locale}/${sit} 武將集合不同`);
                for (const gid of baseIds) {
                    assert.equals(base[gid].length, file[gid].length, `${locale}/${sit}/${gid} 句數不同`);
                    for (const line of file[gid]) assert.isTrue(line.trim().length > 0, `${locale}/${sit}/${gid} 有空句`);
                }
            }
        }
    });

    suite.test('路徑：情境檔位於 data/recruit-lines/<語系>/<情境>', () => {
        assert.equals('data/recruit-lines/en/star_up', recruitLinePath('en', 'star_up'));
    });

    suite.test('ensure 後同步取句；未載入時 pick 回 null', async () => {
        const file = readSituationFile('zh-TW', 'recruit_intro');
        const loader = new FakeLoader({ [recruitLinePath('zh-TW', 'recruit_intro')]: file });
        const svc = new RecruitLineService({ loader, locale: () => 'zh-TW', random: seqRandom([0]) });
        const gid = Object.keys(file)[0];
        assert.isTrue((svc.pick(gid, 'recruit_intro')) === null);
        assert.isTrue(await svc.ensure('recruit_intro'));
        const got = svc.pick(gid, 'recruit_intro');
        assert.isTrue(got !== null && got.text === file[gid][0].trim());
        assert.equals(`recruit:recruit_intro:0`, got!.lineId);
    });

    suite.test('同語系不重複載入；武將無句時回 null', async () => {
        const file = readSituationFile('zh-TW', 'farewell_short');
        const loader = new FakeLoader({ [recruitLinePath('zh-TW', 'farewell_short')]: file });
        const svc = new RecruitLineService({ loader, locale: () => 'zh-TW' });
        await svc.ensure('farewell_short');
        await svc.ensure('farewell_short');
        assert.equals(1, loader.loaded.length);
        assert.isTrue((svc.pick('no-such-general', 'farewell_short')) === null);
    });

    suite.test('語系缺檔時退回 zh-TW 同情境檔', async () => {
        const file = readSituationFile('zh-TW', 'star_up');
        const loader = new FakeLoader({ [recruitLinePath('zh-TW', 'star_up')]: file });
        const svc = new RecruitLineService({ loader, locale: () => 'ja' });
        assert.isTrue(await svc.ensure('star_up'));
        assert.equals(recruitLinePath('zh-TW', 'star_up'), loader.loaded[0]);
    });

    suite.test('不認得的語系當 zh-TW', async () => {
        const file = readSituationFile('zh-TW', 'star_up');
        const loader = new FakeLoader({ [recruitLinePath('zh-TW', 'star_up')]: file });
        const svc = new RecruitLineService({ loader, locale: () => 'xx-YY' });
        assert.isTrue(await svc.ensure('star_up'));
        assert.equals(recruitLinePath('zh-TW', 'star_up'), loader.loaded[0]);
    });

    suite.test('連點避開上一句（有第二句可選時）', async () => {
        const file = readSituationFile('zh-TW', 'first_meet_protagonist');
        const loader = new FakeLoader({ [recruitLinePath('zh-TW', 'first_meet_protagonist')]: file });
        const svc = new RecruitLineService({ loader, locale: () => 'zh-TW', random: seqRandom([0]) });
        await svc.ensure('first_meet_protagonist');
        const gid = Object.keys(file)[0];
        const first = svc.pick(gid, 'first_meet_protagonist', null);
        const second = svc.pick(gid, 'first_meet_protagonist', first!.lineId);
        assert.isTrue(second !== null && second.lineId !== first!.lineId);
    });

    suite.test('releaseAll 釋放已載入檔，之後 pick 回 null', async () => {
        const file = readSituationFile('zh-TW', 'farewell_short');
        const loader = new FakeLoader({ [recruitLinePath('zh-TW', 'farewell_short')]: file });
        const svc = new RecruitLineService({ loader, locale: () => 'zh-TW' });
        await svc.ensure('farewell_short');
        svc.releaseAll();
        assert.equals(1, loader.released.length);
        assert.isTrue((svc.pick(Object.keys(file)[0], 'farewell_short')) === null);
    });

    return suite;
}
