/**
 * LifeSkillLineService.test.ts — 生活技能台詞接遊戲（PROG-2-11199）
 * 驗收：拆檔數與內容完整、語系缺檔退回 zh-TW、武將缺句退回通用句、載入／釋放計數。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    LIFE_SKILL_LINE_KINDS, LifeSkillLineService, fullSliceOf, lifeSkillLinePath,
} from '../assets/scripts/core/dialogue/LifeSkillLineService';
import type { GenericLifeSkillLines, LifeSkillLineLoader } from '../assets/scripts/core/dialogue/LifeSkillLineService';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const LINES_DIR = path.join(DATA, 'life-skill-lines');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const SKILL_IDS = (JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-catalog.json'), 'utf8')) as { skills: { id: string }[] }).skills.map((s) => s.id);
const GENERIC = JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-lines-generic.json'), 'utf8')) as GenericLifeSkillLines;

/** 假讀檔端：記錄載入與釋放次數；files 沒有的路徑回 null */
function isExtraPath(p: string): boolean {
    return p.startsWith('data/dialogue/life/') || p.startsWith('data/dialogue/life-skill-1217-full/');
}

function fakeLoader(files: Record<string, unknown>): LifeSkillLineLoader & { loads: string[]; releases: string[] } {
    const loads: string[] = [];
    const releases: string[] = [];
    return {
        loads, releases,
        // 武將專屬台詞檔（data/dialogue/life，PROG-2-11374）與中台完整版（life-skill-1217-full）不計入通用檔的載入／釋放次數
        load: async (p: string) => {
            if (!isExtraPath(p)) loads.push(p);
            return Object.prototype.hasOwnProperty.call(files, p) ? files[p] : null;
        },
        release: (p: string) => { if (!isExtraPath(p)) releases.push(p); },
    };
}

function makeService(loader: LifeSkillLineLoader, locale: string): LifeSkillLineService {
    return new LifeSkillLineService({ loader, generic: GENERIC, locale: () => locale, random: () => 0 });
}

const smithZh = { 'zhang-fei': { start: '張飛開工', good: '張飛好', fail_or_idle: '張飛失手' } };
const smithEn = { 'zhang-fei': { start: 'ZF start', good: 'ZF good', fail_or_idle: 'ZF fail' } };

export function createLifeSkillLineServiceSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillLineService (PROG-2-11199)');

    suite.test('拆檔：四語系 × 52 技能共 208 檔，且每檔都有 .meta，uuid 不重複', () => {
        const uuids = new Set<string>();
        let count = 0;
        for (const lang of LOCALES) {
            const files = fs.readdirSync(path.join(LINES_DIR, lang)).filter((f) => f.endsWith('.json'));
            assert.equals(SKILL_IDS.length, files.length, `${lang} 檔數應等於技能數`);
            for (const id of SKILL_IDS) {
                const p = path.join(LINES_DIR, lang, `${id}.json`);
                assert.isTrue(fs.existsSync(p), `缺檔 ${lang}/${id}.json`);
                const meta = JSON.parse(fs.readFileSync(`${p}.meta`, 'utf8')) as { uuid: string; importer: string };
                assert.equals('json', meta.importer, 'meta importer');
                assert.isFalse(uuids.has(meta.uuid), `uuid 重複 ${lang}/${id}`);
                uuids.add(meta.uuid);
                count += 1;
            }
        }
        assert.equals(208, count, '總拆檔數');
        for (const lang of LOCALES) assert.isTrue(fs.existsSync(path.join(LINES_DIR, `${lang}.meta`)), `${lang} 資料夾 meta`);
    });

    suite.test('拆檔內容：每檔每位武將三類句皆非空，且四語系武將名單一致', () => {
        for (const id of SKILL_IDS) {
            const base = JSON.parse(fs.readFileSync(path.join(LINES_DIR, 'zh-TW', `${id}.json`), 'utf8')) as Record<string, Record<string, string>>;
            const ids = Object.keys(base).sort();
            assert.isTrue(ids.length > 0, `${id} 不應為空`);
            for (const g of ids) for (const k of LIFE_SKILL_LINE_KINDS) assert.isTrue(!!base[g][k]?.trim(), `${id}/${g}/${k} 空句`);
            for (const lang of LOCALES.slice(1)) {
                const other = JSON.parse(fs.readFileSync(path.join(LINES_DIR, lang, `${id}.json`), 'utf8')) as Record<string, unknown>;
                assert.equals(ids.join(','), Object.keys(other).sort().join(','), `${lang}/${id} 武將名單與 zh-TW 不同`);
            }
        }
    });

    suite.test('通用句：四語系每類至少 3 句', () => {
        for (const lang of LOCALES) for (const k of LIFE_SKILL_LINE_KINDS) {
            assert.isTrue((GENERIC.locales[lang]?.[k]?.length ?? 0) >= 3, `${lang}/${k} 通用句不足 3 句`);
        }
    });

    suite.test('取句：目前語系有檔且武將有句 → 回專屬句', async () => {
        const loader = fakeLoader({ [lifeSkillLinePath('en', 'smithing')]: smithEn });
        const svc = makeService(loader, 'en');
        assert.isTrue(await svc.enter('smithing'), '應載入成功');
        assert.equals('ZF start', svc.lineFor('zhang-fei', 'smithing', 'start'), 'start');
        assert.equals('ZF good', svc.lineFor('zhang-fei', 'smithing', 'good'), 'good');
        assert.equals('ZF fail', svc.lineFor('zhang-fei', 'smithing', 'fail_or_idle'), 'fail_or_idle');
    });

    suite.test('語系缺檔 → 退回 zh-TW 同技能檔', async () => {
        const loader = fakeLoader({ [lifeSkillLinePath('zh-TW', 'smithing')]: smithZh });
        const svc = makeService(loader, 'ja');
        assert.isTrue(await svc.enter('smithing'), '應退回成功');
        assert.equals('張飛開工', svc.lineFor('zhang-fei', 'smithing', 'start'), '應用 zh-TW 句');
        assert.equals(2, loader.loads.length, '先試 ja 再試 zh-TW');
        assert.equals(lifeSkillLinePath('ja', 'smithing'), loader.loads[0], '第一次試目前語系');
    });

    suite.test('武將缺句 → 退回該語系通用句', async () => {
        const loader = fakeLoader({ [lifeSkillLinePath('en', 'smithing')]: smithEn });
        const svc = makeService(loader, 'en');
        await svc.enter('smithing');
        const line = svc.lineFor('nobody', 'smithing', 'good');
        assert.equals(GENERIC.locales.en.good![0], line, '應為 en 通用句（random=0 取第一句）');
    });

    suite.test('兩種語系都缺檔 → enter 回 false，仍能取到通用句', async () => {
        const svc = makeService(fakeLoader({}), 'zh-CN');
        assert.isFalse(await svc.enter('smithing'), '無檔回 false');
        assert.equals(GENERIC.locales['zh-CN'].start![0], svc.lineFor('zhang-fei', 'smithing', 'start'), '通用句');
        assert.equals(0, svc.loadedSkills().length, '不應有已載入技能');
    });

    suite.test('載入釋放：只載入進入的技能；離開才釋放；重複進入以計數管理', async () => {
        const loader = fakeLoader({
            [lifeSkillLinePath('zh-TW', 'smithing')]: smithZh,
            [lifeSkillLinePath('zh-TW', 'fishing')]: smithZh,
        });
        const svc = makeService(loader, 'zh-TW');
        await svc.enter('smithing');
        assert.equals(1, loader.loads.length, '只載入進入的那一個技能檔');
        assert.equals('smithing', svc.loadedSkills().join(','), '已載入清單');
        await svc.enter('smithing');
        assert.equals(1, loader.loads.length, '重複進入不重讀');
        svc.leave('smithing');
        assert.equals(0, loader.releases.length, '還有一個計數，不釋放');
        svc.leave('smithing');
        assert.equals(lifeSkillLinePath('zh-TW', 'smithing'), loader.releases.join(','), '計數歸零才釋放');
        assert.equals(0, svc.loadedSkills().length, '釋放後清單為空');
        svc.leave('smithing');
        assert.equals(1, loader.releases.length, '多餘的 leave 不重複釋放');
        await svc.enter('fishing');
        svc.releaseAll();
        assert.equals(2, loader.releases.length, 'releaseAll 釋放剩下的');
    });

    suite.test('同時進入同一技能（載入中重入）只讀一次檔', async () => {
        const loader = fakeLoader({ [lifeSkillLinePath('zh-TW', 'smithing')]: smithZh });
        const svc = makeService(loader, 'zh-TW');
        const [a, b] = await Promise.all([svc.enter('smithing'), svc.enter('smithing')]);
        assert.isTrue(a && b, '兩次都成功');
        assert.equals(1, loader.loads.length, '只讀一次');
        svc.leave('smithing');
        assert.equals(0, loader.releases.length, '兩個計數');
        svc.leave('smithing');
        assert.equals(1, loader.releases.length, '歸零釋放');
    });

    suite.test('檔案內容壞掉（非物件）→ 釋放並視為缺檔', async () => {
        const loader = fakeLoader({ [lifeSkillLinePath('zh-TW', 'smithing')]: [1, 2] });
        const svc = makeService(loader, 'zh-TW');
        assert.isFalse(await svc.enter('smithing'), '壞檔回 false');
        assert.equals(1, loader.releases.length, '壞檔要釋放');
    });

    suite.test('接線：練習面板走 dialogue.lifeSkillLineSource，並在銷毀時離開技能檔', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeSkillPracticePanel.ts'), 'utf8');
        assert.contains(src, 'lifeSkillLineSource', '面板取台詞來源');
        assert.contains(src, "sayLine('start')", '開始說 start');
        assert.contains(src, "'good' : 'fail_or_idle'", '結果說 good／fail_or_idle');
        assert.contains(src, 'onDestroy', '銷毀時釋放');
        const dlg = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'core', 'dialogue', 'DialogueSystem.ts'), 'utf8');
        assert.contains(dlg, 'lifeSkillLineSource', '台詞系統提供來源');
    });

    return suite;
}

export function createLifeSkillFullPoolSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillLineService（中台完整版加句池）');
    const six = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2'];
    const make = (locale: string) => new LifeSkillLineService({
        loader: {
            async load(path: string) {
                if (path === 'data/dialogue/life-skill-1217-full/farm') return { skill: 'farm', lines: { g1: six } };
                return null;
            },
            release() { /* noop */ },
        },
        generic: { locales: { 'zh-TW': { start: ['通用'], good: ['通用'], fail_or_idle: ['通用'] } } },
        locale: () => locale,
        random: () => 0,
    });
    suite.test('6 句依序拆給三類，句池取到中台句', async () => {
        const svc = make('zh-TW');
        await svc.enter('farm');
        assert.equals(svc.lineFor('g1', 'farm', 'start'), 'a1', 'start 第 1 句');
        assert.equals(fullSliceOf(six, 'good').join('|'), 'b1|b2', 'good 切片');
        assert.equals(fullSliceOf(six, 'fail_or_idle').join('|'), 'c1|c2', 'fail 切片');
    });
    suite.test('非繁中不讀完整版，維持原本的通用句', async () => {
        const svc = make('en');
        await svc.enter('farm');
        assert.equals(svc.lineFor('g1', 'farm', 'start'), '通用', '非繁中');
    });
    return suite;
}
