// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.2 到齡提醒與代安排、§6.3 開蒙問道與四拍開獎；PROG-2-10661（卡 B 畫面流程）
import { KaimengPanelController, type KaimengChildProfile, type KaimengPanelDeps, type KaimengView } from '../assets/scripts/ui/core/KaimengPanelController';
import { guideOfficerName, kaimengDueChildren, KAIMENG_DUE_AGE, type KaimengDueCandidate } from '../assets/scripts/core/systems/KaimengDueReminder';
import { MemorySaveSlicePort } from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import { queryKaimengRecord, type KaimengMentorProfile } from '../assets/scripts/core/services/KaimengRiteService';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('KaimengPanelController');

function fakeLedger(balance: number) {
    const state = { balance };
    return {
        state,
        silverBalance: () => state.balance,
        spendSilver: (amount: number) => {
            if (amount > state.balance) return false;
            state.balance -= amount;
            return true;
        },
        creditSilver: (amount: number) => {
            state.balance += amount;
        },
    };
}

const MALE: KaimengMentorProfile = { id: 'zhang_fei', name: '張飛', gender: 'male', friendLv: 3, shimenId: 'shimen_zhang', shimenName: '張氏武藝會' };
const FEMALE: KaimengMentorProfile = { id: 'sun_shangxiang', name: '孫尚香', gender: 'female', friendLv: 4, shimenId: 'shimen_sun', shimenName: '孫氏會' };
const LOW_MALE: KaimengMentorProfile = { id: 'low_m', name: '路人甲', gender: 'male', friendLv: 0, shimenId: 'shimen_low', shimenName: '無名門' };

interface Harness {
    controller: KaimengPanelController;
    slice: MemorySaveSlicePort;
    ledger: ReturnType<typeof fakeLedger>;
    marked: string[];
    shown: { screen: 'reminder' | 'panel'; view: KaimengView }[];
    hidden: number;
    toasts: string[];
}

function harness(opts: {
    children?: KaimengDueCandidate[];
    done?: string[];
    profiles?: KaimengMentorProfile[];
    compat?: '◎' | '○' | '△' | '×' | null;
    silver?: number;
}): Harness {
    const slice = new MemorySaveSlicePort();
    const ledger = fakeLedger(opts.silver ?? 1000);
    const marked: string[] = [];
    const shown: Harness['shown'] = [];
    const toasts: string[] = [];
    const h: Harness = { controller: null as unknown as KaimengPanelController, slice, ledger, marked, shown, hidden: 0, toasts };
    const children = opts.children ?? [{ childId: 'kid', name: '趙小機', age: 6 }];
    const done = new Set(opts.done ?? []);
    const profiles = opts.profiles ?? [MALE, FEMALE];
    const deps: KaimengPanelDeps = {
        children: () => children,
        isDone: (id) => done.has(id) || queryKaimengRecord(slice, id) !== undefined,
        child: (id): KaimengChildProfile | null => {
            const c = children.find((x) => x.childId === id);
            if (!c) return null;
            return { childId: id, surname: '趙', givenName: c.name.slice(1), age: c.age, year: 2026, isRebornBody: c.isRebornBody === true };
        },
        mentors: () => ({
            profiles,
            roster: profiles.map((p) => ({ id: p.id, gender: p.gender, available: true })),
        }),
        compatOf: () => (opts.compat === undefined ? '○' : opts.compat),
        saveSlice: slice,
        ledger,
        markDone: (id) => { marked.push(id); done.add(id); },
        show: (screen, view) => { shown.push({ screen, view }); },
        hide: () => { h.hidden += 1; },
        toast: (m) => { toasts.push(m); },
        // 測試用字典：只認得代辦按鈕鍵，其餘回 key
        text: (key, ...args) => (key === 'ui.kaimeng.remind.delegate' ? `由${args[0]}帶隊代辦` : key),
    };
    h.controller = new KaimengPanelController(deps);
    return h;
}

const ALL_TEXT = (v: KaimengView | null): string => (v ? Object.values(v.texts).join('|') : '');

suite.test('到齡判定：年齡達 5 歲或再育體，且未開蒙才列入提醒', () => {
    const list = kaimengDueChildren(
        [
            { childId: 'young', name: '小', age: KAIMENG_DUE_AGE - 1 },
            { childId: 'due', name: '甲', age: KAIMENG_DUE_AGE },
            { childId: 'done', name: '乙', age: 9 },
            { childId: 'reborn', name: '丙', age: 0, isRebornBody: true },
        ],
        (id) => id === 'done',
    );
    assert.equals(2, list.length);
    assert.equals('due', list[0].childId);
    assert.equals('reborn', list[1].childId);
});

suite.test('提醒免自動開蒙：沒有到齡子嗣時不開窗、不寫存檔', () => {
    const h = harness({ children: [{ childId: 'kid', name: '趙小機', age: 3 }] });
    assert.isFalse(h.controller.openReminder());
    assert.equals(0, h.shown.length);
    assert.equals(0, h.marked.length);
});

suite.test('提醒列出到齡子嗣；代辦與逐一進入都只到面板，不執行開蒙', () => {
    const h = harness({ children: [{ childId: 'a', name: '趙甲', age: 6 }, { childId: 'b', name: '趙乙', age: 7 }] });
    assert.isTrue(h.controller.openReminder());
    assert.equals('reminder', h.controller.step);
    h.controller.startChild('b');
    assert.equals('panel', h.controller.step);
    h.controller.delegate();
    assert.equals('panel', h.controller.step);
    assert.equals(0, h.marked.length);
    assert.equals(1000, h.ledger.state.balance);
});

suite.test('相性未算出時開蒙不可開始：不扣銀兩、不寫存檔、不標記完成', () => {
    const h = harness({ compat: null });
    h.controller.startChild('kid');
    h.controller.pickMentor('male', 0);
    h.controller.pickMentor('female', 0);
    h.controller.start();
    assert.equals('panel', h.controller.step);
    assert.equals(0, h.marked.length);
    assert.equals(1000, h.ledger.state.balance);
    assert.isTrue(queryKaimengRecord(h.slice, 'kid') === undefined);
});

suite.test('代辦由引導官預挑友誼最高的一男一女，方針求穩，仍需按開始才執行', () => {
    const h = harness({ profiles: [LOW_MALE, MALE, FEMALE] });
    h.controller.startChild('kid');
    h.controller.delegate();
    const view = h.controller.view();
    assert.isTrue(view !== null);
    assert.equals(0, h.marked.length);
    assert.contains(ALL_TEXT(view), guideOfficerName());
});

suite.test('完整流程：選一男一女、開始開蒙 → 扣束脩、寫 lineage、標記完成、四拍後回提醒或關窗', () => {
    const h = harness({ children: [{ childId: 'a', name: '趙甲', age: 6 }, { childId: 'b', name: '趙乙', age: 6 }] });
    h.controller.openReminder();
    h.controller.startChild('a');
    h.controller.pickMentor('male', 0);
    h.controller.pickMentor('female', 0);
    h.controller.pickPolicy('risk');
    h.controller.start();
    assert.equals('beats', h.controller.step);
    assert.lengthEquals(1, h.marked);
    assert.equals('a', h.marked[0]);
    assert.equals(840, h.ledger.state.balance);
    assert.isTrue(queryKaimengRecord(h.slice, 'a') !== undefined);
    h.controller.nextBeat();
    h.controller.nextBeat();
    h.controller.nextBeat();
    assert.equals('beats', h.controller.step);
    h.controller.nextBeat();
    assert.equals('reminder', h.controller.step);
    assert.equals('b', h.controller.dueList()[0].childId);
    h.controller.startChild('b');
    h.controller.pickMentor('male', 0);
    h.controller.pickMentor('female', 0);
    h.controller.start();
    for (let i = 0; i < 4; i += 1) h.controller.nextBeat();
    assert.equals('closed', h.controller.step);
    assert.equals(2, h.marked.length);
});

suite.test('銀兩不足時擋下，不扣、不寫、不標記', () => {
    const h = harness({ silver: 10 });
    h.controller.startChild('kid');
    h.controller.pickMentor('male', 0);
    h.controller.pickMentor('female', 0);
    h.controller.start();
    assert.equals(10, h.ledger.state.balance);
    assert.equals(0, h.marked.length);
    assert.isTrue(queryKaimengRecord(h.slice, 'kid') === undefined);
});

suite.test('玩家可見文字不含「血統」「AI」「系統」，引導官名字來自資料欄位', () => {
    const h = harness({});
    h.controller.openReminder();
    const reminder = h.controller.view();
    h.controller.startChild('kid');
    h.controller.delegate();
    const panel = h.controller.view();
    for (const text of [ALL_TEXT(reminder), ALL_TEXT(panel)]) {
        assert.notContains(text, '血統');
        assert.notContains(text, 'AI');
        assert.notContains(text, '系統');
    }
    assert.equals('阿米', guideOfficerName());
});

export function createKaimengPanelControllerSuite(): TestSuite {
    return suite;
}
