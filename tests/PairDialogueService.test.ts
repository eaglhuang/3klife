// @spec-source → 武將台詞系統（PROG-2-9964）；同僚／對手閒聊（PROG-2-11283）
/**
 * PairDialogueService.test.ts — 同僚／對手閒聊：字號檢查器（句中稱呼的「字」必須是對話對象的字，
 * 字號表以 tools_node/pair-courtesy-names.json 為準）、資料完整性（四語系對齊、日文句長 ≤ 40 字）、
 * 載入退回、取句與順序對調、釋放。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    PAIR_DIALOGUE_LOCALES,
    PairDialogueService,
    pairDialoguePath,
    type PairDialogueFile,
    type PairDialogueLoader,
} from '../assets/scripts/core/dialogue/PairDialogueService';
import { TestSuite, assert } from './TestRunner';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'pair-dialogues');
const NAMES_FILE = path.join(__dirname, '..', 'tools_node', 'pair-courtesy-names.json');

/** 句中可能出現的「字」前綴（與 12/08 人工抽查問題相符）；字號表內的字一律以表判定 */
const UNVERIFIED_RE = /(^|[，。！？、\s])([子仲叔季伯元士幼休孟奉文][一-鿿])(?=[兄啊吧呢喔啦，。！？,!?\s]|$)/g;
/** 不是人名字號的固定詞 */
const SAFE_WORDS = new Set(['仲春', '子嗣']);

export interface CourtesyNames {
    [id: string]: { name: string; zi: string };
}

export interface CourtesyFlag {
    speaker: string;
    listener: string;
    token: string;
    reason: 'owner-mismatch' | 'unverified';
}

/**
 * 字號檢查：一句話中出現某武將的字，必須是「聽話者」的字。
 * 出現他人或說話者本人的字 → owner-mismatch；字號表沒有、又像字號的詞 → unverified。
 */
export function checkCourtesyLine(text: string, speaker: string, listener: string, names: CourtesyNames): CourtesyFlag[] {
    const flags: CourtesyFlag[] = [];
    const byZi = new Map<string, string[]>();
    for (const [id, v] of Object.entries(names)) {
        byZi.set(v.zi, [...(byZi.get(v.zi) ?? []), id]);
    }
    const zis = [...byZi.keys()].sort((a, b) => b.length - a.length);
    let rest = text;
    for (const zi of zis) {
        if (!rest.includes(zi)) continue;
        const owners = byZi.get(zi) ?? [];
        if (!(owners.length === 1 && owners[0] === listener)) {
            flags.push({ speaker, listener, token: zi, reason: 'owner-mismatch' });
        }
        rest = rest.split(zi).join(' ');
    }
    const re = new RegExp(UNVERIFIED_RE.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        const token = m[2];
        if (byZi.has(token) || SAFE_WORDS.has(token)) continue;
        flags.push({ speaker, listener, token, reason: 'unverified' });
    }
    return flags;
}

/** 整個語系檔的字號檢查（每組對話兩句都要過） */
export function checkCourtesyFile(file: PairDialogueFile, names: CourtesyNames): CourtesyFlag[] {
    const flags: CourtesyFlag[] = [];
    for (const key of Object.keys(file)) {
        const [a, b] = key.split('__');
        for (const line of file[key].lines) {
            flags.push(...checkCourtesyLine(line.A, a, b, names));
            flags.push(...checkCourtesyLine(line.B, b, a, names));
        }
    }
    return flags;
}

function readPairFile(locale: string): PairDialogueFile {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${locale}.json`), 'utf8')).data as PairDialogueFile;
}

function readNames(): CourtesyNames {
    return JSON.parse(fs.readFileSync(NAMES_FILE, 'utf8')).names as CourtesyNames;
}

class FakeLoader implements PairDialogueLoader {
    public readonly loaded: string[] = [];
    public readonly released: string[] = [];
    constructor(private readonly _files: Record<string, unknown>) {}
    async load(p: string): Promise<unknown | null> {
        const data = this._files[p];
        if (!data) return null;
        this.loaded.push(p);
        return data;
    }
    release(p: string): void { this.released.push(p); }
}

const SAMPLE: PairDialogueFile = {
    'cao-hong__cao-ren': {
        relation: '同僚',
        lines: [
            { A: '子孝，今日糧草你點清了？', B: '子廉放心，都點好了。' },
            { A: '子廉，你又遲到了。', B: '子孝別念了。' },
        ],
    },
    'cao-cao__guo-jia': {
        relation: '同僚',
        lines: [{ A: '奉孝，又在偷懶？', B: '丞相放心，我在想計策。' }],
    },
};

function seqRandom(values: number[]): () => number {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
}

export function createPairDialogueServiceSuite(): TestSuite {
    const suite = new TestSuite('PairDialogueService (同僚閒聊 PROG-2-11283)');

    suite.test('字號檢查器：稱呼對象正確的字通過；他人或本人的字判為不符', () => {
        const names: CourtesyNames = {
            'cao-hong': { name: '曹洪', zi: '子廉' },
            'cao-ren': { name: '曹仁', zi: '子孝' },
        };
        assert.equals(0, checkCourtesyLine('子廉，糧草點好了嗎？', 'cao-ren', 'cao-hong', names).length);
        assert.equals(1, checkCourtesyLine('子孝，糧草點好了嗎？', 'cao-ren', 'cao-hong', names).length);
        assert.equals('owner-mismatch', checkCourtesyLine('子孝，糧草點好了嗎？', 'cao-ren', 'cao-hong', names)[0].reason);
        assert.equals(0, checkCourtesyLine('子廉兄，我在練字。', 'cao-ren', 'cao-hong', names).length);
    });

    suite.test('字號檢查器：表內沒有的字號視為未驗證；固定詞不算', () => {
        const names: CourtesyNames = { 'cao-hong': { name: '曹洪', zi: '子廉' } };
        const flags = checkCourtesyLine('子建，今日你又讀書？仲春的風很好。', 'cao-hong', 'cao-zhi', names);
        assert.equals(1, flags.length);
        assert.equals('unverified', flags[0].reason);
        assert.equals('子建', flags[0].token);
    });

    suite.test('資料：四語系檔存在，每組對話兩句俱全、句子非空', () => {
        for (const locale of PAIR_DIALOGUE_LOCALES) {
            const file = readPairFile(locale);
            const keys = Object.keys(file);
            assert.greaterOrEqual(1, keys.length);
            for (const key of keys) {
                assert.isTrue(file[key].lines.length >= 1, `${key} 無對話`);
                for (const line of file[key].lines) {
                    assert.isTrue(typeof line.A === 'string' && line.A.trim().length > 0, `${key} ${locale} A 空`);
                    assert.isTrue(typeof line.B === 'string' && line.B.trim().length > 0, `${key} ${locale} B 空`);
                }
            }
        }
    });

    suite.test('資料：四語系組合鍵與句數一致；日文每句 ≤ 40 字', () => {
        const base = readPairFile('zh-TW');
        for (const locale of PAIR_DIALOGUE_LOCALES) {
            const file = readPairFile(locale);
            assert.equals(Object.keys(base).sort().join('|'), Object.keys(file).sort().join('|'), `${locale} 組合鍵不一致`);
            for (const key of Object.keys(base)) {
                assert.equals(base[key].lines.length, file[key].lines.length, `${key} ${locale} 句數不一致`);
            }
        }
        for (const key of Object.keys(readPairFile('ja'))) {
            for (const line of readPairFile('ja')[key].lines) {
                assert.isTrue([...line.A].length <= 40, `${key} ja A 超過 40 字`);
                assert.isTrue([...line.B].length <= 40, `${key} ja B 超過 40 字`);
            }
        }
    });

    suite.test('資料：zh-TW 通過字號檢查（zh-CN 與 zh-TW 同組同句，由剔除流程同步處理）', () => {
        const names = readNames();
        const flags = checkCourtesyFile(readPairFile('zh-TW'), names);
        assert.equals(0, flags.length, `zh-TW 字號問題：${flags.slice(0, 3).map((f) => f.token).join('、')}`);
    });

    suite.test('路徑：語系檔位於 data/pair-dialogues/<語系>', () => {
        assert.equals('data/pair-dialogues/zh-TW', pairDialoguePath('zh-TW'));
    });

    suite.test('真實語系檔：照遊戲讀到的整份 JSON（含 version／locale 外層）餵進服務，查得到、取得到句', async () => {
        for (const locale of PAIR_DIALOGUE_LOCALES) {
            const raw: unknown = JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${locale}.json`), 'utf8'));
            const loader = new FakeLoader({ [pairDialoguePath(locale)]: raw });
            const svc = new PairDialogueService({ isAdult: () => true, loader, locale: () => locale, random: seqRandom([0]) });
            assert.isTrue(await svc.ensure(), `${locale} 載入失敗`);
            const file = readPairFile(locale);
            for (const key of Object.keys(file)) {
                const [x, y] = key.split('__');
                assert.isTrue(svc.hasPair(y, x), `${locale} ${key} 查不到`);
            }
            const [x, y] = Object.keys(file)[0].split('__');
            assert.equals(file[`${x}__${y}`].relation, svc.relationOf(x, y));
            assert.equals(file[`${x}__${y}`].lines[0].A.trim(), svc.pick(x, y)?.text);
        }
    });

    suite.test('ensure 後可取句；順序對調（甲乙與乙甲皆可查）；無對話回 null', async () => {
        const loader = new FakeLoader({ 'data/pair-dialogues/zh-TW': SAMPLE });
        const svc = new PairDialogueService({ isAdult: () => true, loader, locale: () => 'zh-TW', random: seqRandom([0]) });
        assert.isFalse(svc.hasPair('cao-hong', 'cao-ren'));
        assert.isTrue(await svc.ensure());
        const pick = svc.pick('cao-ren', 'cao-hong');
        assert.isTrue(pick !== null);
        assert.equals('cao-hong', pick!.first);
        assert.equals('cao-ren', pick!.second);
        assert.equals('同僚', pick!.relation);
        assert.equals(null, svc.pick('cao-ren', 'cao-ren'));
        assert.equals(null, svc.pick('lu-bu', 'cao-cao'));
    });

    suite.test('同語系不重複載入；語系缺檔退回 zh-TW', async () => {
        const loader = new FakeLoader({ 'data/pair-dialogues/zh-TW': SAMPLE });
        const svc = new PairDialogueService({ isAdult: () => true, loader, locale: () => 'en' });
        await svc.ensure();
        await svc.ensure();
        assert.equals(1, loader.loaded.length);
        assert.isTrue(svc.hasPair('cao-cao', 'guo-jia'));
    });

    suite.test('連點避開上一句（有第二組可選時）', async () => {
        const loader = new FakeLoader({ 'data/pair-dialogues/zh-TW': SAMPLE });
        const svc = new PairDialogueService({ isAdult: () => true, loader, locale: () => 'zh-TW', random: seqRandom([0]) });
        await svc.ensure();
        const first = svc.pick('cao-hong', 'cao-ren');
        const second = svc.pick('cao-hong', 'cao-ren', first!.lineId);
        assert.isTrue(second !== null);
        assert.isTrue(second!.lineId !== first!.lineId);
    });

    suite.test('releaseAll 釋放已載入檔，之後 pick 回 null', async () => {
        const loader = new FakeLoader({ 'data/pair-dialogues/zh-TW': SAMPLE });
        const svc = new PairDialogueService({ isAdult: () => true, loader, locale: () => 'zh-TW' });
        await svc.ensure();
        svc.releaseAll();
        assert.equals(1, loader.released.length);
        assert.equals(null, svc.pick('cao-hong', 'cao-ren'));
    });

    return suite;
}
