/**
 * AcademyChronicleKind.test.ts — 學府編年紀錄「穩定 kind」與 i18n 標題（PROG-2-11572，codereview4 L5）
 *
 * 鎖住三件事：
 * 1. 判斷一律看 kind：期中未達標、訓練失敗（無全勤年）、期中達標（看板）、師承提示（畫面）不再依賴中文 title。
 * 2. 顯示文字由 i18n 鍵產生：四語系都有 全部 kind 的標題；en 標題不含中文。
 * 3. 舊存檔只有中文 title 時，用對照表推回 kind（同一份存檔的判斷結果不變）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_CHRONICLE_DESC_NAMES, ACADEMY_CHRONICLE_DESC_ZH_TW,
    ACADEMY_CHRONICLE_KINDS,
    ACADEMY_CHRONICLE_LEGACY_KINDS,
    ACADEMY_CHRONICLE_LEGACY_TITLE_KIND,
    ACADEMY_CHRONICLE_TITLE_ZH_TW,
    academyChronicleDescKey,
    academyChronicleTitleKey,
    chronicleKindOf,
    type AcademyChronicle,
    type AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { isAcademyMidtermMissed } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { buildGraduationSettleInput } from '../assets/scripts/core/systems/nurture/AcademyGraduationWire';
import { chronicleDetailText, chronicleLineText, chronicleTitleText } from '../assets/scripts/ui/core/AcademyChronicleText';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

function chronicle(partial: Partial<AcademyChronicle> & { title: string }): AcademyChronicle {
    return { turn: 1, description: '', highlightScore: 0, ...partial } as AcademyChronicle;
}

/** 只帶判斷需要的欄位的最小快照（其餘欄位不被讀取） */
function snapshotWith(chronicles: AcademyChronicle[], extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return { currentTurn: 20, gimmickStatePayload: {}, chronicles, ...extra } as unknown as AcademyStateSnapshot;
}

export function createAcademyChronicleKindSuite(): TestSuite {
    const suite = new TestSuite('AcademyChronicleKind');

    suite.test('kind 清單共 39 種，且每種都有對應的 zh-TW 退回標題', () => {
        assert.equals(39, ACADEMY_CHRONICLE_KINDS.length, 'kind 數量（舊 19＋潁水清談系 11＋季初機遇 2＋江東 1＋隆中 1＋洛陽 2＋幽州 2＋保底 1）');
        for (const kind of ACADEMY_CHRONICLE_KINDS) {
            assert.isTrue(ACADEMY_CHRONICLE_TITLE_ZH_TW[kind].length > 0, `${kind} 有退回標題`);
        }
    });

    suite.test('舊存檔對照表涵蓋引擎舊版寫出的每一種中文標題，且可推回正確 kind', () => {
        for (const kind of ACADEMY_CHRONICLE_LEGACY_KINDS) {
            const zh = ACADEMY_CHRONICLE_TITLE_ZH_TW[kind];
            assert.equals(kind, ACADEMY_CHRONICLE_LEGACY_TITLE_KIND[zh], `中文「${zh}」推回 ${kind}`);
        }
        assert.equals('TRAIN_FAILED', chronicleKindOf(chronicle({ title: '訓練失敗' })), '舊存檔只有 title 時推回 kind');
    });

    suite.test('四個語系都有全部 kind 的標題鍵，值非空且不等於鍵名', () => {
        const locales = ['zh-TW', 'zh-CN', 'en', 'ja'];
        for (const locale of locales) {
            const table = loadLocale(locale);
            for (const kind of ACADEMY_CHRONICLE_KINDS) {
                const key = academyChronicleTitleKey(kind);
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺 ${key}`);
                assert.isTrue(table[key] !== key, `${locale} ${key} 不可是鍵名本身`);
            }
        }
    });

    suite.test('en 標題不含中文（學府紀事標題英文化）', () => {
        const en = loadLocale('en');
        for (const kind of ACADEMY_CHRONICLE_KINDS) {
            const value = en[academyChronicleTitleKey(kind)];
            assert.isFalse(CJK.test(value), `en ${kind} 含中文：${value}`);
        }
    });

    suite.test('chronicleTitleText：有 kind 時經語系表查標題；英文查詢回英文、無語系表回 zh-TW 退回', () => {
        const en = loadLocale('en');
        const lookup = (key: string): string => en[key] ?? key;
        const entry = chronicle({ title: academyChronicleTitleKey('TRAIN_FAILED'), kind: 'TRAIN_FAILED' });
        assert.equals(en[academyChronicleTitleKey('TRAIN_FAILED')], chronicleTitleText(entry, lookup), 'en 顯示英文');
        assert.equals('訓練失敗', chronicleTitleText(entry), '無語系表時退回 zh-TW');
    });

    suite.test('判斷只看 kind：title 被改成任何字串，期中未達標仍由 kind 認定', () => {
        const byKind = snapshotWith([chronicle({ title: 'whatever', kind: 'MIDTERM_MISSED' })]);
        assert.isTrue(isAcademyMidtermMissed(byKind), 'kind=MIDTERM_MISSED 即為未達標');
        const notMissed = snapshotWith([chronicle({ title: '期中未達標', kind: 'MIDTERM_MET' })]);
        assert.isFalse(isAcademyMidtermMissed(notMissed), 'kind 為達標時，中文 title 不得覆蓋 kind');
    });

    suite.test('舊存檔（無 kind、無 midtermMissed 旗標）仍由中文 title 推回期中未達標', () => {
        const legacy = snapshotWith([chronicle({ title: '期中未達標' })]);
        assert.isTrue(isAcademyMidtermMissed(legacy), '舊存檔以 title 推回 kind');
    });

    suite.test('全勤年判斷只看 TRAIN_FAILED：無 kind 的中文「訓練失敗」舊紀錄仍算失敗', () => {
        const snap = snapshotWith(
            [chronicle({ title: '訓練失敗', turn: 15 })],
            { currentTurn: 18 } as Partial<AcademyStateSnapshot>,
        );
        const input = buildGraduationSettleInput(snap);
        assert.isFalse(input.flawlessYear === true, '本學年有訓練失敗，非全勤');
        const clean = snapshotWith([chronicle({ title: 'x', kind: 'SUMMER_CAMP_END', turn: 15 })], { currentTurn: 18 } as Partial<AcademyStateSnapshot>);
        assert.isTrue(buildGraduationSettleInput(clean).flawlessYear === true, '無訓練失敗紀錄即全勤');
    });

    suite.test('引擎編年不再把中文寫進 title：AcademyTrainingEngine.ts 沒有 title 字面量含中文，判斷也不比對中文', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', 'AcademyTrainingEngine.ts'), 'utf8') as string;
        const cjkTitle = /title:\s*'[^']*[㐀-鿿]/;
        assert.isFalse(cjkTitle.test(src), '編年 title 字面量不得含中文');
        assert.isFalse(/\.title\s*(===|!==)\s*'/.test(src), '不得以 title 字面量比對判斷');
    });

    suite.test('引擎編年 description 不寫中文字面量：每行 description 都不含 CJK（改為 i18n 鍵＋descArgs）', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', 'AcademyTrainingEngine.ts'), 'utf8') as string;
        const bad = src.split('\n').filter((l) => /description:/.test(l) && CJK.test(l));
        assert.equals(0, bad.length, `仍有中文 description：${bad.map((l) => l.trim()).join(' | ')}`);
    });

    suite.test('編年 description 鍵四語系齊全，值非空且不等於鍵名；en 值不含中文', () => {
        // 新鍵在翻譯併入前只登記在 i18n-requests/：中文須與程式備援一致；併入 zh-TW 後照常查四語
        const pending = ['academy-rite-tactic-full-1226', 'academy-rite-trait-full-1226', 'academy-rite-trait-swap-1226'].flatMap((task) =>
            (JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests', `${task}.json`), 'utf8') as string) as { requests: { key: string; zhTW: string }[] }).requests);
        for (const name of ACADEMY_CHRONICLE_DESC_NAMES) {
            const key = academyChronicleDescKey(name);
            const request = pending.find((r) => r.key === key);
            if (request && loadLocale('zh-TW')[key] === undefined) {
                assert.equals(ACADEMY_CHRONICLE_DESC_ZH_TW[name], request.zhTW, `${key} 請求檔與備援不一致`);
                continue;
            }
            for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
                const table = loadLocale(locale);
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺 ${key}`);
                assert.isTrue(table[key] !== key, `${locale} ${key} 不可是鍵名本身`);
            }
            assert.isFalse(CJK.test(loadLocale('en')[key]), `en ${key} 含中文`);
        }
    });

    suite.test('en 顯示：鍵＋descArgs 組出的編年內文不含中文（數值、屬性、適性、印記由語系或既有查表換名）', () => {
        const en = loadLocale('en');
        const lookup = (key: string): string => en[key] ?? key;
        const samples: AcademyChronicle[] = [
            { turn: 3, kind: 'TRAIN_SPRAIN', title: academyChronicleTitleKey('TRAIN_SPRAIN'), description: academyChronicleDescKey('train_sprain'), descArgs: ['STR'], highlightScore: 0 },
            { turn: 18, kind: 'MIDTERM_MISSED', title: academyChronicleTitleKey('MIDTERM_MISSED'), description: academyChronicleDescKey('midterm_missed'), descArgs: [120, -5, 3], highlightScore: 0 },
            { turn: 12, kind: 'ANCESTRAL_MIDTERM', title: academyChronicleTitleKey('ANCESTRAL_MIDTERM'), description: academyChronicleDescKey('ancestral_apt'), descArgs: ['LEA', 3, 'terrain:water'], highlightScore: 2 },
            { turn: 20, kind: 'MARK_FORGED', title: academyChronicleTitleKey('MARK_FORGED'), description: academyChronicleDescKey('mark_forged'), descArgs: ['mark_jiangdong_navy', 3], highlightScore: 2 },
            { turn: 12, kind: 'MIDTERM_CHOICE', title: academyChronicleTitleKey('MIDTERM_CHOICE'), description: academyChronicleDescKey('midterm_choice'), descArgs: ['BALANCE'], highlightScore: 1 },
            { turn: 36, kind: 'GRADUATION', title: academyChronicleTitleKey('GRADUATION'), description: academyChronicleDescKey('graduation'), highlightScore: 2 },
        ];
        for (const s of samples) {
            const text = chronicleLineText(s, lookup);
            assert.isFalse(CJK.test(text), `en 內文含中文：${text}`);
        }
    });

    suite.test('顯示相容：鍵缺語系時退回 zh-TW；舊存檔中文 description 原文顯示', () => {
        const entry = { turn: 3, title: '', kind: 'TRAIN_SPRAIN' as const, description: academyChronicleDescKey('train_sprain'), descArgs: ['STR'] };
        assert.contains(chronicleDetailText(entry), '訓練', '無語系表時退回 zh-TW');
        assert.equals('傷勢隨時間痊癒了', chronicleDetailText({ title: '', description: '傷勢隨時間痊癒了', turn: 1 }), '舊存檔原文');
    });

        suite.test('學府專屬紀錄（潁水清談系）每種都有穩定 kind，四語系標題齊全，en 不含中文（PROG-2-11594）', () => {
        const yingchuanKinds = [
            'YC_LAST_STAND', 'YC_MASTER_ENDORSEMENT', 'YC_DEBATE', 'YC_DEBATE_SETBACK', 'YC_TRAIN_SETBACK', 'YC_EPIPHANY',
            'YC_EVT_SHUIJING_QUESTION', 'YC_EVT_YINGSHUI_GATHERING', 'YC_EVT_XUN_LIBRARY', 'YC_EVT_CRITIC_DISPUTE', 'YC_EVT_FINAL_STRATEGY',
        ];
        for (const kind of yingchuanKinds) {
            assert.isTrue((ACADEMY_CHRONICLE_KINDS as readonly string[]).indexOf(kind) >= 0, `缺 kind ${kind}`);
        }
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = loadLocale(locale);
            for (const kind of yingchuanKinds) {
                const key = `ui.academy.chronicle.kind.${kind.toLowerCase()}`;
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺 ${key}`);
            }
        }
        const en = loadLocale('en');
        for (const kind of yingchuanKinds) {
            const key = `ui.academy.chronicle.kind.${kind.toLowerCase()}`;
            assert.isFalse(CJK.test(en[key] ?? ''), `en ${key} 含中文：${en[key]}`);
        }
    });

    suite.test('舊存檔的學府專屬中文標題（如「潁水清談」）不推回新 kind，原文顯示', () => {
        assert.equals(undefined, chronicleKindOf({ title: '潁水清談' }), '舊存檔無 kind 時不推回新 kind');
        const en = loadLocale('en');
        const lookup = (key: string): string => en[key] ?? key;
        assert.equals('潁水清談', chronicleTitleText({ title: '潁水清談', turn: 6 }, lookup), '舊存檔標題照原文');
    });

    suite.test('全部類型掃描：每個 kind 的標題與每個編年內文鍵，四語系渲染後都不露內部代碼（TAC_／GEN_／stat／terrain／mark_ 等）', () => {
        const RAW_CODE = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b[a-z]+_[a-z0-9_]+\b|\b[A-Za-z]+:[A-Za-z0-9_]+\b|\{\d+\}/;
        const locales = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
        const tables: Record<string, Record<string, string>> = {};
        for (const locale of locales) tables[locale] = loadLocale(locale);
        const SAMPLE_ARGS: (string | number)[] = ['TACA_01', 'GEN_LIUBEI', 'STR', 'terrain:water', 'mark_jiangdong_navy', 'BALANCE', 3, 2];
        const noIdName = undefined;
        for (const locale of locales) {
            const table = tables[locale];
            const lookup = (key: string): string => table[key] ?? key;
            for (const kind of ACADEMY_CHRONICLE_KINDS) {
                const title = chronicleTitleText({ turn: 1, title: '', kind }, lookup, noIdName);
                assert.isFalse(RAW_CODE.test(title), `${locale} ${kind} 標題露出代碼：${title}`);
                assert.isTrue(title.length > 0 && title !== academyChronicleTitleKey(kind), `${locale} ${kind} 標題為空或為鍵名`);
            }
            for (const name of ACADEMY_CHRONICLE_DESC_NAMES) {
                const line = chronicleLineText(
                    { turn: 1, title: '', kind: 'SCHOOL_EVENT', description: academyChronicleDescKey(name), descArgs: SAMPLE_ARGS },
                    lookup,
                    noIdName,
                );
                assert.isFalse(RAW_CODE.test(line), `${locale} ${name} 內文露出代碼：${line}`);
            }
        }
    });

    return suite;
}
