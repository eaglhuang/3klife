/**
 * HeroWishesPick.wire.test.ts — 年初三選一接線（PROG-2-11196）
 * 抽選排除去年、定案只寫回一次、已定案不可再換、版面節點涵蓋 FlowView、四語系鍵值對齊、玩家可見文字無禁用詞。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { heroWishCopy, loadHeroWishTable, type HeroWishGender } from '../assets/scripts/core/systems/HeroWishes';
import {
    HeroWishPickController,
    type HeroWishPickDeps,
    type HeroWishPickRecord,
} from '../assets/scripts/ui/core/HeroWishPickController';

const UI_SPEC = path.resolve(__dirname, '../assets/resources/ui-spec');
const I18N = path.resolve(__dirname, '../assets/resources/i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const FORBIDDEN = ['AI', '系統'];

function readJson(file: string): any {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function dictOf(locale: string): Record<string, string> {
    return readJson(path.join(I18N, `${locale}.json`));
}

/** 與正式 t() 同規則：{name} 以參數替換，缺鍵直接丟錯以免漏譯 */
function makeT(locale: string): HeroWishPickDeps['t'] {
    const dict = dictOf(locale);
    return (key, params = {}) => {
        const raw = dict[key];
        if (raw === undefined) throw new Error(`缺少 i18n 鍵 ${key}（${locale}）`);
        return raw.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
    };
}

/** 固定序列亂數，讓抽籤可重現 */
function seqRng(values: number[]): () => number {
    let i = 0;
    return () => values[i++ % values.length];
}

function layoutIds(node: any, out: Set<string>): Set<string> {
    if (node && typeof node === 'object') {
        if (typeof node.id === 'string') out.add(node.id);
        for (const child of node.children ?? []) layoutIds(child, out);
    }
    return out;
}

function layoutTextKeys(node: any, out: string[]): string[] {
    if (node && typeof node === 'object') {
        if (typeof node.textKey === 'string') out.push(node.textKey);
        for (const child of node.children ?? []) layoutTextKeys(child, out);
    }
    return out;
}

function makeController(opts: {
    rng?: () => number;
    lastYearWishId?: string | null;
    pickedWishId?: string | null;
    gender?: HeroWishGender;
    records?: HeroWishPickRecord[];
} = {}): HeroWishPickController {
    const records = opts.records ?? [];
    return new HeroWishPickController({
        year: 3,
        gender: opts.gender ?? 'female',
        rng: opts.rng ?? seqRng([0.1, 0.5, 0.9, 0.3]),
        lastYearWishId: opts.lastYearWishId,
        pickedWishId: opts.pickedWishId,
        commit: record => records.push(record),
        t: makeT('zh-TW'),
        table: loadHeroWishTable(),
    });
}

export function createHeroWishesPickWireSuite(): TestSuite {
    const suite = new TestSuite('HeroWishesPick wire (年初三選一 PROG-2-11196)');

    suite.test('年初抽三個不重複的願望，且排除去年的願望', () => {
        const lastYear = 'best_work';
        const ctl = makeController({ lastYearWishId: lastYear });
        const ids = ctl.choices.map(w => w.id);
        assert.equals(3, ids.length);
        assert.equals(3, new Set(ids).size);
        assert.isFalse(ids.includes(lastYear), '去年的願望不應再出現');
    });

    suite.test('抽選可重現：同一組亂數得到同一組三選項', () => {
        const a = makeController({ rng: seqRng([0.2, 0.7, 0.4]) }).choices.map(w => w.id).join(',');
        const b = makeController({ rng: seqRng([0.2, 0.7, 0.4]) }).choices.map(w => w.id).join(',');
        assert.equals(a, b);
    });

    suite.test('定案寫回一次：record 帶年份、所選 id 與三個提供的 id', () => {
        const records: HeroWishPickRecord[] = [];
        const ctl = makeController({ records });
        const offered = ctl.choices.map(w => w.id);
        assert.isTrue(ctl.pick(1));
        assert.equals(1, records.length);
        assert.equals(3, records[0].year);
        assert.equals(offered[1], records[0].wishId);
        assert.equals(offered.join(','), records[0].offeredIds.join(','));
        assert.equals(offered[1], ctl.pickedWishId);
        assert.isTrue(ctl.message.includes(ctl.choices[1].title));
    });

    suite.test('定案後不可再換：第二次 pick 回 false、不寫回', () => {
        const records: HeroWishPickRecord[] = [];
        const ctl = makeController({ records });
        assert.isTrue(ctl.pick(0));
        assert.isFalse(ctl.pick(2));
        assert.equals(1, records.length);
        assert.equals(ctl.choices[0].id, ctl.pickedWishId);
        assert.equals('今年的願望已經定下，不能再換。', ctl.message);
    });

    suite.test('不存在的選項回 false，且不寫回', () => {
        const records: HeroWishPickRecord[] = [];
        const ctl = makeController({ records });
        assert.isFalse(ctl.pick(3));
        assert.isFalse(ctl.pick(-1));
        assert.equals(0, records.length);
        assert.equals(null, ctl.pickedWishId);
        assert.equals('沒有這個選項。', ctl.message);
    });

    suite.test('存檔已定案時注入 pickedWishId，pick 一律拒絕，選項全部停用', () => {
        const records: HeroWishPickRecord[] = [];
        const ctl = makeController({ records, pickedWishId: 'cozy_life' });
        assert.isFalse(ctl.pick(0));
        assert.equals(0, records.length);
        const view = ctl.getFlowView();
        assert.isFalse(view.enabled.hwOption0);
        assert.isFalse(view.enabled.hwOption1);
        assert.isFalse(view.enabled.hwOption2);
    });

    suite.test('FlowView：選項文字帶題目、獎勵、條件與性別台詞；定案後停用', () => {
        const ctl = makeController({ gender: 'male' });
        const view = ctl.getFlowView();
        const first = ctl.choices[0];
        assert.isTrue(view.texts.hwOption0Label.includes(first.title));
        assert.isTrue(view.texts.hwOption0Label.includes(String(first.rewardSilver)));
        assert.equals(first.desc, view.texts.hwOption0Desc);
        assert.equals(heroWishCopy(first, 'offer', 'male'), view.texts.hwOption0Copy);
        assert.isTrue(view.enabled.hwOption0);
        assert.isFalse(view.actives.hwResultLabel);
        ctl.pick(0);
        const after = ctl.getFlowView();
        assert.isFalse(after.enabled.hwOption0);
        assert.isTrue(after.actives.hwResultLabel);
        assert.equals(ctl.message, after.texts.hwResultLabel);
    });

    suite.test('版面節點涵蓋 FlowView 所有 key；三個選項按鈕都在版面內', () => {
        const layout = readJson(path.join(UI_SPEC, 'layouts/hero-wish-pick-main.json'));
        const nodes = layoutIds(layout.root, new Set());
        const view = makeController().getFlowView();
        for (const key of [...Object.keys(view.texts), ...Object.keys(view.enabled), ...Object.keys(view.actives)]) {
            assert.isTrue(nodes.has(key), `版面缺節點 ${key}`);
        }
        for (const i of [0, 1, 2]) assert.isTrue(nodes.has(`hwOption${i}`), `缺按鈕 hwOption${i}`);
    });

    suite.test('年初版面與畫面規格接線：screen 指向 layout 與 skin，且檔案存在', () => {
        const screen = readJson(path.join(UI_SPEC, 'screens/hero-wish-pick-screen.json'));
        assert.equals('hero-wish-pick-main', screen.layout);
        assert.equals('hero-wish-pick-screen.skin', screen.skin);
        assert.isTrue(fs.existsSync(path.join(UI_SPEC, 'layouts', `${screen.layout}.json`)));
        assert.isTrue(fs.existsSync(path.join(UI_SPEC, 'skins', `${screen.skin}.json`)));
    });

    suite.test('四語系 ui.herowish.* 鍵完全對齊，且版面 textKey 四語都有', () => {
        const base = Object.keys(dictOf('zh-TW')).filter(k => k.startsWith('ui.herowish.')).sort();
        assert.isTrue(base.length >= 11, `鍵數不足 ${base.length}`);
        for (const locale of LOCALES) {
            const keys = Object.keys(dictOf(locale)).filter(k => k.startsWith('ui.herowish.')).sort();
            assert.equals(base.join(','), keys.join(','), `${locale} 鍵不齊`);
        }
        const layout = readJson(path.join(UI_SPEC, 'layouts/hero-wish-pick-main.json'));
        for (const key of layoutTextKeys(layout.root, [])) {
            for (const locale of LOCALES) assert.isTrue(key in dictOf(locale), `${locale} 缺 textKey ${key}`);
        }
    });

    suite.test('四語系佔位符與 zh-TW 相同（變數不漏、不多）', () => {
        const ph = (s: string): string => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
        const base = dictOf('zh-TW');
        for (const key of Object.keys(base).filter(k => k.startsWith('ui.herowish.'))) {
            for (const locale of LOCALES) {
                assert.equals(ph(base[key]), ph(dictOf(locale)[key]), `${locale} ${key} 佔位符不符`);
            }
        }
    });

    suite.test('玩家可見文字（zh-TW 與版面預設字）不含禁用詞 AI／系統', () => {
        const dict = dictOf('zh-TW');
        const texts = Object.entries(dict).filter(([k]) => k.startsWith('ui.herowish.')).map(([, v]) => v);
        const layout = readJson(path.join(UI_SPEC, 'layouts/hero-wish-pick-main.json'));
        const defaults: string[] = [];
        const walk = (n: any): void => {
            if (!n || typeof n !== 'object') return;
            if (typeof n.text === 'string') defaults.push(n.text);
            for (const c of n.children ?? []) walk(c);
        };
        walk(layout.root);
        for (const text of [...texts, ...defaults]) {
            for (const bad of FORBIDDEN) assert.isFalse(text.includes(bad), `「${text}」含禁用詞 ${bad}`);
        }
    });

    return suite;
}
