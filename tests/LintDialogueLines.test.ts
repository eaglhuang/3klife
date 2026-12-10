/**
 * lint-dialogue-lines 台詞掃描工具單元測試。
 * 工具：tools_node/lint-dialogue-lines.js（只讀掃描，不改台詞資料）。
 * 覆蓋：禁字／血腥字、同組重複句、佔位符跨語系不一致、缺語系、句子過長、單語來源、
 *       學府台詞庫欄位、i18n 鍵略過、真實資料可解析。
 */
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

type Leaf = {
    file: string;
    locale: string | null;
    family: string;
    path: string;
    setKey: string | null;
    text: string;
    hasLocaleToken: boolean;
};
type Finding = { type: string; severity: string; locale?: string | null; family?: string; missing?: string[]; term?: string; expected?: string; actual?: string; firstPath?: string; length?: number };
type LintResult = { findings: Finding[]; stats: { leaves: number } };
type ToolModule = {
    extractLeaves(json: unknown, relFile: string, source?: Record<string, unknown>): Leaf[];
    lintLeaves(leaves: Leaf[], options?: { maxZh?: number; maxEn?: number; lexicon?: string[] }): LintResult;
    collectLeaves(rootDir?: string): { leaves: Leaf[]; parseErrors: { file: string; message: string }[] };
    renderMarkdown(result: unknown, meta: { generatedAt: string; gitRev: string }): string;
};

const tool = require('../tools_node/lint-dialogue-lines.js') as ToolModule;
const ROOT = path.join(__dirname, '..');

function typesOf(findings: Finding[]): string[] {
    return findings.map((f) => f.type);
}

function lintOne(relFile: string, json: unknown, options?: { maxZh?: number; maxEn?: number; lexicon?: string[] }): LintResult {
    return tool.lintLeaves(tool.extractLeaves(json, relFile, {}), options);
}

export function createLintDialogueLinesSuite(): TestSuite {
    const suite = new TestSuite('LintDialogueLines');

    suite.test('同一句在四語系目錄下攤平成同一個群組（family），語系分別記錄', () => {
        const zh = tool.extractLeaves({ ahui: { stranger: ['你好。'] } }, 'affinity-lines/zh-TW/greet.json', {});
        const en = tool.extractLeaves({ ahui: { stranger: ['Hello.'] } }, 'affinity-lines/en/greet.json', {});
        assert.equals(zh[0].family, en[0].family, '兩個語系的群組鍵應相同');
        assert.equals('zh-TW', zh[0].locale, 'zh 語系');
        assert.equals('en', en[0].locale, 'en 語系');
        assert.isTrue(zh[0].hasLocaleToken, '有語系結構');
    });

    suite.test('學府台詞庫：textZhTw／textEn 欄位視為語系，metadata 欄位不算台詞', () => {
        const lib = {
            format: '3klife-dialogue-library',
            lines: [{ key: 'abc', contextTag: 'academy-outing-spring', textZhTw: '紙鳶飛高了。', textEn: 'The kite flies high.' }],
        };
        const leaves = tool.extractLeaves(lib, 'academy-lines/academy-lines.library.json', { textKeysOnly: true });
        assert.lengthEquals(2, leaves, '只收兩個文字欄位');
        const locales = leaves.map((l) => l.locale).sort();
        assert.equals('en', locales[0], '英文欄位');
        assert.equals('zh-TW', locales[1], '繁中欄位');
    });

    suite.test('i18n 鍵（如 life.scene_line.gov_hall.1）不是台詞，略過', () => {
        const leaves = tool.extractLeaves({ lines: [{ key: 'life.scene_line.gov_hall.1' }] }, 'life-scene-lines.json', {});
        assert.lengthEquals(0, leaves, 'i18n 鍵不收');
    });

    suite.test('缺語系：某句只有 zh-TW 與 en，會報出缺 zh-CN 與 ja', () => {
        const zh = tool.extractLeaves({ a: ['一句話。'] }, 'dialogue/generic/zh-TW.json', {});
        const en = tool.extractLeaves({ a: ['A line.'] }, 'dialogue/generic/en.json', {});
        const r = tool.lintLeaves([...zh, ...en]);
        const miss = r.findings.filter((f) => f.type === 'missing_locale');
        assert.lengthEquals(1, miss, '一個群組缺語系');
        assert.equals('zh-CN,ja', (miss[0].missing || []).join(','), '缺少的語系');
    });

    suite.test('四語系齊全時不報缺語系', () => {
        const leaves = ['zh-TW', 'zh-CN', 'en', 'ja'].flatMap((loc) =>
            tool.extractLeaves({ a: ['句子。'] }, `dialogue/generic/${loc}.json`, {}));
        const r = tool.lintLeaves(leaves);
        assert.lengthEquals(0, r.findings.filter((f) => f.type === 'missing_locale'), '齊全不應報缺');
    });

    suite.test('佔位符不一致：zh 寫 {general}，en 寫 {enemy}，應報佔位符錯誤', () => {
        const zh = tool.extractLeaves({ b: ['把{general}借你。'] }, 'dialogue/generic/zh-TW.json', {});
        const en = tool.extractLeaves({ b: ['Take {enemy}.'] }, 'dialogue/generic/en.json', {});
        const r = tool.lintLeaves([...zh, ...en]);
        const ph = r.findings.filter((f) => f.type === 'placeholder');
        assert.lengthEquals(1, ph, '應有一筆佔位符錯誤');
        assert.equals('error', ph[0].severity, '嚴重等級');
    });

    suite.test('佔位符一致（同為 {general}）不報錯', () => {
        const zh = tool.extractLeaves({ b: ['借你{general}。'] }, 'dialogue/generic/zh-TW.json', {});
        const en = tool.extractLeaves({ b: ['Lend you {general}.'] }, 'dialogue/generic/en.json', {});
        const r = tool.lintLeaves([...zh, ...en]);
        assert.lengthEquals(0, r.findings.filter((f) => f.type === 'placeholder'), '一致不應報');
    });

    suite.test('禁字：台詞含 AI 或 系統 應報禁字；血統（遊戲名詞）不算血腥字', () => {
        const r = lintOne('dialogue/generic/zh-TW.json', { a: ['這套系統好像有問題。', '我的血統很好。'] });
        const forbidden = r.findings.filter((f) => f.type === 'forbidden');
        assert.equals(1, forbidden.length, '只有系統命中');
        assert.equals('系統', forbidden[0].term, '命中字');
        assert.lengthEquals(0, r.findings.filter((f) => f.type === 'blood'), '血統不應命中血腥字');
    });

    suite.test('AI 只做整詞比對：AI 命中，但 maid 這類字不命中', () => {
        const hit = lintOne('dialogue/generic/en.json', { a: ['The AI is here.'] });
        assert.isTrue(typesOf(hit.findings).includes('forbidden'), 'AI 應命中');
        const miss = lintOne('dialogue/generic/en.json', { a: ['A maid is here.'] });
        assert.isFalse(typesOf(miss.findings).includes('forbidden'), 'maid 不應命中');
    });

    suite.test('血腥字：中文「鮮血」與英文 bloodshed 都會命中', () => {
        const zh = lintOne('dialogue/generic/zh-TW.json', { a: ['滿地鮮血，好不嚇人。'] });
        assert.isTrue(typesOf(zh.findings).includes('blood'), '鮮血應命中');
        const en = lintOne('dialogue/generic/en.json', { a: ['The bloodshed was terrible.'] });
        assert.isTrue(typesOf(en.findings).includes('blood'), 'bloodshed 應命中');
    });

    suite.test('生活台詞禁字表（lexicon）子字串命中', () => {
        const leaves = tool.extractLeaves({ a: ['斧頭卡住了，媽的。'] }, 'life-skill-lines/zh-TW/woodcutting.json', {});
        const r = tool.lintLeaves(leaves, { lexicon: ['媽的'] });
        const lex = r.findings.filter((f) => f.type === 'lexicon');
        assert.lengthEquals(1, lex, '禁字表命中一次');
        assert.equals('error', lex[0].severity, '禁字表為 error');
    });

    suite.test('同組（同一陣列）內重複句會被抓到；標點與空白差異視為同句', () => {
        const r = lintOne('dialogue/generic/zh-TW.json', { a: ['今天天氣好。', '今天天氣好！', '明天見。'] });
        const dup = r.findings.filter((f) => f.type === 'duplicate');
        assert.lengthEquals(1, dup, '只有一組重複');
    });

    suite.test('不同陣列之間的相同句不算同組重複', () => {
        const r = lintOne('dialogue/generic/zh-TW.json', { a: ['好的。'], b: ['好的。'] });
        assert.lengthEquals(0, r.findings.filter((f) => f.type === 'duplicate'), '跨組不算');
    });

    suite.test('句子過長：CJK 超過 maxZh 或其他語系超過 maxEn 才報', () => {
        const long = '字'.repeat(61);
        const r1 = lintOne('dialogue/generic/zh-TW.json', { a: [long] }, { maxZh: 60, maxEn: 160 });
        assert.lengthEquals(1, r1.findings.filter((f) => f.type === 'too_long'), '61 字超過 60');
        const okZh = lintOne('dialogue/generic/zh-TW.json', { a: ['字'.repeat(60)] }, { maxZh: 60, maxEn: 160 });
        assert.lengthEquals(0, okZh.findings.filter((f) => f.type === 'too_long'), '60 字剛好不報');
        const longEn = lintOne('dialogue/generic/en.json', { a: ['x'.repeat(161)] }, { maxZh: 60, maxEn: 160 });
        assert.lengthEquals(1, longEn.findings.filter((f) => f.type === 'too_long'), '英文 161 字超過 160');
    });

    suite.test('單語來源：整個檔案沒有語系結構，報為單語來源', () => {
        const leaves = tool.extractLeaves({ lines: ['一句話。'] }, 'hall-map/hall-chat-lines.json', {});
        const r = tool.lintLeaves(leaves);
        const single = r.findings.filter((f) => f.type === 'single_language');
        assert.lengthEquals(1, single, '應報一筆單語來源');
        assert.equals('warning', single[0].severity, '單語來源為 warning');
    });

    suite.test('metadata 欄位（schema、_comment、note）不算台詞', () => {
        const leaves = tool.extractLeaves({ schema: 'x.v1', _comment: '說明文字', lines: [] }, 'general-gacha-lines.json', {});
        assert.lengthEquals(0, leaves, 'metadata 不收');
    });

    suite.test('真實資料：所有台詞 JSON 都能解析（parseErrors 為 0），且掃到句子', () => {
        const r = tool.collectLeaves(ROOT);
        assert.lengthEquals(0, r.parseErrors, '不應有解析失敗');
        assert.greaterOrEqual(1000, r.leaves.length, '應掃到千句以上');
    });

    suite.test('報告渲染：Markdown 含摘要與各檢查章節標題', () => {
        const r = tool.lintLeaves([]);
        const md = tool.renderMarkdown({ ...r, stats: { ...r.stats, files: 0, families: 0, perFileLocale: {} }, parseErrors: [], candidates: [], maxZh: 60, maxEn: 160 }, { generatedAt: 'T', gitRev: 'abc' });
        assert.contains(md, '## 摘要', '有摘要章節');
        assert.contains(md, '## 禁字（AI／系統）與血腥字', '有禁字章節');
        assert.contains(md, '只讀', '註明只讀');
    });

    return suite;
}
