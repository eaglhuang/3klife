/**
 * LifeSkillDialogueLine.test.ts — 武將專屬生活技能台詞（PROG-2-11374）與禁字掃描。
 * 驗收：台詞檔全部掃描無禁字、無「AI」「系統」、無英文字母；專屬句優先；缺專屬句退回通用句。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    LifeSkillLineService, lifePersonalLinePath, lifeSkillLinePath,
} from '../assets/scripts/core/dialogue/LifeSkillLineService';
import type { GenericLifeSkillLines, LifeSkillLineLoader } from '../assets/scripts/core/dialogue/LifeSkillLineService';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const PERSONAL_ZH = path.join(DATA, 'dialogue', 'life', 'zh-TW');
const BANNED = JSON.parse(fs.readFileSync(path.join(DATA, 'dialogue', 'life', 'banned-words.json'), 'utf8')) as { words: string[] };
const GENERIC = JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-lines-generic.json'), 'utf8')) as GenericLifeSkillLines;
const FORBIDDEN_WORDS = [/\bAI\b/, /系統/];

function allPersonalLines(): { file: string; general: string; line: string }[] {
    const out: { file: string; general: string; line: string }[] = [];
    for (const f of fs.readdirSync(PERSONAL_ZH).filter((x) => x.endsWith('.json'))) {
        const obj = JSON.parse(fs.readFileSync(path.join(PERSONAL_ZH, f), 'utf8')) as Record<string, string[]>;
        for (const [general, lines] of Object.entries(obj)) for (const line of lines) out.push({ file: f, general, line });
    }
    return out;
}

function fakeLoader(files: Record<string, unknown>): LifeSkillLineLoader {
    return {
        load: async (p: string) => (Object.prototype.hasOwnProperty.call(files, p) ? files[p] : null),
        release: () => { /* noop */ },
    };
}

export function createLifeSkillDialogueLineSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillDialogueLine');

    suite.test('禁字掃描：全部武將專屬台詞不含禁字表、「AI」「系統」或英文字母', () => {
        const hits: string[] = [];
        for (const { file, general, line } of allPersonalLines()) {
            for (const w of BANNED.words) if (line.includes(w)) hits.push(`${file} ${general}: ${line}`);
            for (const re of FORBIDDEN_WORDS) if (re.test(line)) hits.push(`${file} ${general}: ${line}`);
            if (/[A-Za-z]/.test(line)) hits.push(`${file} ${general}: ${line}`);
        }
        assert.equals(0, hits.length, `命中：${hits.slice(0, 5).join(' | ')}`);
    });

    suite.test('禁字表：含 他娘的 與 他奶奶 等粗口', () => {
        assert.isTrue(BANNED.words.includes('他娘的'), '禁字表含他娘的');
        assert.isTrue(BANNED.words.includes('他奶奶'), '禁字表含他奶奶');
    });

    suite.test('專屬台詞：有專屬句時優先於通用句', async () => {
        const personal = { 'cao-cao': ['專屬甲', '專屬乙'] };
        const loader = fakeLoader({
            [lifeSkillLinePath('zh-TW', 'smithing')]: { 'cao-cao': { start: '通用起手' } },
            [lifePersonalLinePath('zh-TW', 'smithing')]: personal,
        });
        const svc = new LifeSkillLineService({ loader, generic: GENERIC, locale: () => 'zh-TW', random: () => 0 });
        assert.isTrue(await svc.enter('smithing'));
        const got = svc.lineFor('cao-cao', 'smithing', 'start');
        assert.isTrue(got === '專屬甲' || got === '專屬乙', `應取專屬句，實得 ${got}`);
    });

    suite.test('專屬台詞缺該武將 → 退回同技能通用檔，再退回通用句', async () => {
        const loader = fakeLoader({
            [lifeSkillLinePath('zh-TW', 'smithing')]: { 'liu-bei': { start: '劉備通用' } },
            [lifePersonalLinePath('zh-TW', 'smithing')]: { 'cao-cao': ['曹操專屬'] },
        });
        const svc = new LifeSkillLineService({ loader, generic: GENERIC, locale: () => 'zh-TW', random: () => 0 });
        await svc.enter('smithing');
        assert.equals('劉備通用', svc.lineFor('liu-bei', 'smithing', 'start'));
        const fallback = svc.lineFor('nobody', 'smithing', 'start');
        assert.isTrue(fallback.length > 0, '最後退回通用句');
    });

    suite.test('專屬台詞檔缺檔：只有通用檔時行為照舊', async () => {
        const loader = fakeLoader({
            [lifeSkillLinePath('zh-TW', 'fishing')]: { 'cao-cao': { good: '好魚' } },
        });
        const svc = new LifeSkillLineService({ loader, generic: GENERIC, locale: () => 'zh-TW', random: () => 0 });
        assert.isTrue(await svc.enter('fishing'));
        assert.equals('好魚', svc.lineFor('cao-cao', 'fishing', 'good'));
    });

    return suite;
}
