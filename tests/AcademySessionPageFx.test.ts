/**
 * AcademySessionPage 版面（PROG-2-12624）
 *
 * 涵蓋：「+N」錨點與失敗字（失敗不畫加號）、數字條用 fx.valueOf、「？」說明鈕與說明面板的開關、
 * 教官頭像圈的彩圈門檻與引擎 resonance.bondMin 同一來源（數值不變）、橫屏入口鈕的字不截（夏訓狀態句會改兩欄）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import mentorTrainingJson from '../assets/resources/data/academy-mentor-training-config.json';
import { SESSION_HELP_FALLBACK_ZH, sessionHelpModel, sessionHelpNumbers } from '../assets/scripts/ui/coreux/AcademySessionHelp';
import { academySessionScreen, sessionBondTier, type AcademySessionFxView } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { UxButton, UxHead, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { ACADEMY_BOND_RING_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyBondRing';
import { trainingRingTier } from '../assets/scripts/core/systems/nurture/AcademyBondRingTraining';
import { SAME_SCHOOL_BOND_MIN } from '../assets/scripts/core/systems/nurture/AcademySameSchoolTraining';

const ROOT = path.resolve(__dirname, '..');
const STATS = ['str', 'int', 'lea', 'pol', 'cha'] as const;

function courses(values: Record<string, number>, mentors: Record<string, { id: string; name: string; bond: number }[]> = {}): AcademySessionExtra['courses'] {
    return STATS.map((stat) => ({
        action: `course:${stat}`,
        label: stat,
        detail: '',
        sub: '',
        rainbow: false,
        selected: false,
        enabled: true,
        stat,
        statShort: stat.toUpperCase(),
        value: values[stat] ?? 40,
        gain: '',
        fail: '',
        bonus: '',
        mentors: mentors[stat] ?? [],
    })) as unknown as AcademySessionExtra['courses'];
}

function extraOf(over: Partial<AcademySessionExtra> & { entries?: AcademySessionExtra['entries'] }, values: Record<string, number> = {}, mentors: Record<string, { id: string; name: string; bond: number }[]> = {}): AcademySessionExtra {
    return {
        energyLine: '',
        hintLine: '',
        notice: '',
        guide: '',
        courses: courses(values, mentors),
        panel: null,
        shop: null,
        shopEntry: { label: '商店', enabled: true, visible: false },
        ...over,
    } as AcademySessionExtra;
}

function inputOf(extra: AcademySessionExtra): AcademySessionInput {
    return { seasonNo: 1, currentWeek: 2, mentorName: '甲', dialogue: '測試台詞', canTrain: true, canRest: true, extra };
}

const NO_LOOKUP = (): string | undefined => undefined;

const NO_FX: AcademySessionFxView = {
    valueOf: (_stat, after) => after,
    failed: false,
    failText: '訓練失敗',
    capped: false,
    capText: '已達上限',
    help: { open: false, title: '修業說明', body: '內文', closeLabel: '知道了' },
};

/** 橫屏 1600×900 設計座標（scale 1），沒有安全區 */
function screenOf(extra: AcademySessionExtra, fx: Partial<Omit<AcademySessionFxView, 'valueOf'>> = {}, valueOf: AcademySessionFxView['valueOf'] = NO_FX.valueOf) {
    const view = academySessionPageView(inputOf(extra), NO_LOOKUP);
    return academySessionScreen(1600, 900, view, undefined, { ...NO_FX, ...fx, valueOf });
}

const texts = (items: UxItem[]): UxText[] => items.filter((i): i is UxText => i.k === 'text');
const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');

export function createAcademySessionPageFxSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionPageFx (修業頁版面 PROG-2-12624)');

    suite.test('「+N」：每個增加的維度有一個錨點，文字與增量一致，錨點在畫面內', () => {
        const s = screenOf(extraOf({ trainDeltas: [{ stat: 'str', text: '+3' }, { stat: 'int', text: '+2' }] }));
        const plus = texts(s.items).map((t) => t.text).filter((t) => t.startsWith('+'));
        assert.equals('+3,+2', plus.join(','));
        assert.equals(2, s.chips.length);
        assert.equals('str', s.chips[0].stat);
        assert.equals('int', s.chips[1].stat);
        for (const c of s.chips) {
            assert.isTrue(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1600 && c.y + c.h <= 900, `${c.stat} 錨點在畫面內`);
        }
    });

    suite.test('失敗：顯示失敗字，沒有任何加號，錨點為空', () => {
        const s = screenOf(extraOf({ trainDeltas: [] }), { failed: true, failText: '訓練失敗，這次沒有成長' });
        const all = texts(s.items).map((t) => t.text);
        assert.isTrue(all.includes('訓練失敗，這次沒有成長'), '失敗字要出現');
        assert.isFalse(all.some((t) => t.startsWith('+')), '不畫加號');
        assert.equals(0, s.chips.length);
    });

    suite.test('數字條：課程卡的大數字用 fx.valueOf（動畫中是增加前的值）', () => {
        const extra = extraOf({ trainDeltas: [{ stat: 'str', text: '+3' }] }, { str: 53 });
        const shown = screenOf(extra, {}, (stat, after) => (stat === 'str' ? 50 : after));
        const all = texts(shown.items).map((t) => t.text);
        assert.isTrue(all.includes('50'), '畫面顯示 50');
        assert.isFalse(all.includes('53'), '動畫中不顯示最終值');
        const done = screenOf(extra, {}, (_s, after) => after);
        assert.isTrue(texts(done.items).map((t) => t.text).includes('53'), '動畫後回到真實值');
    });

    suite.test('「？」說明鈕：右上有一顆，動作為 help，文字為 ?；面板預設收起', () => {
        const s = screenOf(extraOf({}));
        const help = buttons(s.items).find((b) => b.name === 'SessionHelp');
        assert.isTrue(!!help, '有 SessionHelp 鈕');
        assert.equals('help', help!.action);
        assert.equals('?', help!.label);
        assert.isTrue(help!.x > 500 && help!.y < 100, '位於左欄標題列右端（靠上）');
        assert.isFalse(buttons(s.items).some((b) => b.name === 'SessionHelpClose'), '面板收起時沒有關閉鈕');
    });

    suite.test('說明面板展開：標題、內文與關閉鈕都出現', () => {
        const s = screenOf(extraOf({}), { help: { open: true, title: '修業說明', body: '一段內文', closeLabel: '知道了' } });
        const all = texts(s.items).map((t) => t.text);
        assert.isTrue(all.includes('修業說明'));
        assert.isTrue(all.includes('一段內文'));
        const close = buttons(s.items).find((b) => b.name === 'SessionHelpClose');
        assert.isTrue(!!close);
        assert.equals('help', close!.action, '關閉鈕與 ? 同一個動作（再按收起）');
    });

    suite.test('教官頭像圈：彩圈門檻與引擎 resonance.bondMin 同一來源，數值不變（40／60／80）', () => {
        assert.equals(80, SAME_SCHOOL_BOND_MIN, '引擎門檻');
        assert.equals(mentorTrainingJson.resonance.bondMin, SAME_SCHOOL_BOND_MIN, '與 JSON 相同');
        assert.equals(40, ACADEMY_BOND_RING_CONFIG.thresholds.single);
        assert.equals(60, ACADEMY_BOND_RING_CONFIG.thresholds.double);
        for (let bond = 0; bond <= 100; bond++) {
            assert.equals(trainingRingTier(bond), sessionBondTier(bond), `bond=${bond} 頁面與訓練判定一致`);
        }
        assert.equals('rainbow', sessionBondTier(SAME_SCHOOL_BOND_MIN));
        assert.equals('double', sessionBondTier(SAME_SCHOOL_BOND_MIN - 1));
    });

    suite.test('教官頭像：畫面上的頭像外圈級別來自上面的對齊規則', () => {
        const mentors = { str: [{ id: 'a', name: '甲', bond: 79 }, { id: 'b', name: '乙', bond: 80 }] };
        const s = screenOf(extraOf({}, {}, mentors));
        const heads = s.items.filter((i): i is UxHead => i.k === 'head');
        const byId = Object.fromEntries(heads.map((h) => [h.id, h.bond]));
        assert.equals('double', byId.a);
        assert.equals('rainbow', byId.b);
    });

    suite.test('橫屏入口鈕：夏訓狀態句太長時改兩欄，字不截（含 2 欄寬度）', () => {
        const entries = [
            { action: 'outing', label: '外出', sub: '', enabled: true, visible: true },
            { action: 'canteen', label: '食堂', sub: '蔥油餅　精力 +20', enabled: true, visible: true },
            { action: 'summer', label: '夏訓進行中，還剩 3 回合', sub: '', enabled: true, visible: true },
            { action: 'ledger', label: '學識帳本', sub: '', enabled: true, visible: true },
        ];
        const s = screenOf(extraOf({ entries } as Partial<AcademySessionExtra>));
        const btns = buttons(s.items).filter((b) => b.name.startsWith('SessionEntry'));
        assert.equals(4, btns.length);
        for (const b of btns) assert.isFalse(b.label!.includes('…'), `${b.label} 不截字`);
        const summer = btns.find((b) => b.action === 'summer')!;
        assert.equals('夏訓進行中，還剩 3 回合', summer.label);
        assert.isTrue(summer.w > 400, '兩欄：格寬變寬');
        assert.isTrue(summer.y > btns[0].y, '第二列');
    });

    suite.test('橫屏入口鈕：字都放得下時維持四欄一列', () => {
        const entries = [
            { action: 'outing', label: '外出', sub: '', enabled: true, visible: true },
            { action: 'canteen', label: '食堂', sub: '', enabled: true, visible: true },
            { action: 'summer', label: '開始夏訓', sub: '', enabled: true, visible: true },
            { action: 'ledger', label: '學識帳本', sub: '', enabled: true, visible: true },
        ];
        const s = screenOf(extraOf({ entries } as Partial<AcademySessionExtra>));
        const btns = buttons(s.items).filter((b) => b.name.startsWith('SessionEntry'));
        assert.equals(btns[0].y, btns[3].y, '同一列');
        assert.isTrue(btns[0].w < 250, '四欄寬');
    });

    suite.test('說明內文：數字取自程式與設定；單圈雙圈加成預設未開放，不寫成已生效', () => {
        const identityLookup = (key: string): string => key;
        const numbers = sessionHelpNumbers();
        assert.equals(80, numbers.rainbowBond);
        assert.equals(165, numbers.bonusPct);
        assert.equals(40, numbers.singleBond);
        assert.equals(60, numbers.doubleBond);
        assert.isFalse(numbers.ringBonusOn, '預設關');
        const off = sessionHelpModel(identityLookup, true);
        assert.isTrue(off.body.includes('80'), '彩圈門檻');
        assert.isTrue(off.body.includes('1.65'), '友情訓練倍率');
        assert.isTrue(off.body.includes('目前未開放，暫無加成'), '關閉時寫未開放');
        assert.isFalse(off.body.includes('已開放'), '不寫成已生效');
        assert.isFalse(off.body.includes('{'), '佔位符都已帶入');
        assert.equals('?', off.buttonLabel);
        const on = sessionHelpModel(identityLookup, true, { ...numbers, ringBonusOn: true });
        assert.isTrue(on.body.includes('已開放，依設定計算'), '開啟時才寫已開放');
    });

    suite.test('說明面板的中文後備字與 PROG-2-12624.json 的 zhTW 一致（缺譯時顯示的字＝請求檔的字）', () => {
        const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests', 'PROG-2-12624.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const zh = new Map(doc.requests.map((r) => [r.key, r.zhTW]));
        for (const key of Object.keys(SESSION_HELP_FALLBACK_ZH)) {
            assert.equals(zh.get(key), SESSION_HELP_FALLBACK_ZH[key], `${key} 後備字與請求檔不同`);
        }
    });

    suite.test('說明模組原始碼不寫死中文（中文後備字集中在 AcademySessionHelp，且只在註解外）', () => {
        const helpButton = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'AcademyHelpButton.ts'), 'utf8');
        assert.isFalse(/[\u4e00-\u9fff]/.test(helpButton.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')));
    });

    suite.test('滿值成功（五維已滿或上限）：顯示中性「已達上限」，不出現失敗字、沒有加號', () => {
        const s = screenOf(extraOf({ trainDeltas: [] }), { capped: true, capText: '已達上限，這次沒有增加' });
        const all = texts(s.items).map((t) => t.text);
        assert.isTrue(all.includes('已達上限，這次沒有增加'), '已達上限字要出現');
        assert.isFalse(all.some((t) => t.includes('訓練失敗')), '不寫失敗');
        assert.isFalse(all.some((t) => t.startsWith('+')), '不畫加號');
        assert.equals(0, s.chips.length);
    });

    suite.test('失敗：顯示失敗字，不出現已達上限字', () => {
        const s = screenOf(extraOf({ trainDeltas: [] }), { failed: true, failText: '訓練失敗，這次沒有成長', capped: false, capText: '已達上限，這次沒有增加' });
        const all = texts(s.items).map((t) => t.text);
        assert.isTrue(all.includes('訓練失敗，這次沒有成長'));
        assert.isFalse(all.includes('已達上限，這次沒有增加'));
    });

    suite.test('沒有結果（休息後、讀檔重進）：兩種判語都不出現', () => {
        const s = screenOf(extraOf({ trainDeltas: [] }));
        const all = texts(s.items).map((t) => t.text);
        assert.isFalse(all.some((t) => t.includes('訓練失敗')));
        assert.isFalse(all.some((t) => t.includes('已達上限')));
    });

    return suite;
}
