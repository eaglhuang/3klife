// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1、§6.3、§6.5；PROG-2-11178
/**
 * KaimengFlowController.test.ts — 開蒙禮彈窗：資格、不預設選擇、守門、缺人延後、已開蒙不可重複、確認寫入、版面與四語系對照。
 *
 * Unity 對照：EditMode Test，驗 view-model 與 presenter，不開 Scene。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    EMPTY_KAIMENG_SELECTION,
    KAIMENG_ROUND,
    KaimengPopupController,
    kaimengDue,
    kaimengViewModel,
    nextKaimengMentorId,
    resolveKaimengPair,
    type KaimengChildInfo,
    type KaimengPopupView,
    type KaimengSelection,
} from '../assets/scripts/ui/core/KaimengFlowController';
import type { KaimengMentorProfile } from '../assets/scripts/core/services/KaimengRiteService';
import type { RosterMentorEntry } from '../assets/scripts/core/systems/RitualCeremonyModel';
import type { ISaveSlicePort } from '../assets/scripts/core/shared-base/SharedBasePorts';
import { SHARED_BASE_SAVE_KEYS, type LineageSaveSlice, type SharedBaseSaveKey } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const ROOT = path.resolve(__dirname, '..');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function loadDict(locale: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', locale + '.json'), 'utf8')) as Record<string, string>;
}

const ZH = loadDict('zh-TW');
const t = (key: string): string => ZH[key] ?? key;

/** 記憶體存檔切片：記錄寫入次數，讓測試能確認「未確認就不寫」。 */
function memorySlice(initial: Partial<LineageSaveSlice> = {}): ISaveSlicePort & { writes: number; data: Record<string, unknown> } {
    const store: { writes: number; data: Record<string, unknown> } = { writes: 0, data: {} };
    if (Object.keys(initial).length > 0) store.data[SHARED_BASE_SAVE_KEYS.lineage] = initial;
    return {
        get writes() { return store.writes; },
        get data() { return store.data; },
        read<T>(key: SharedBaseSaveKey): T | undefined { return store.data[key] as T | undefined; },
        write<T>(key: SharedBaseSaveKey, value: T) {
            store.writes++;
            store.data[key] = value;
            return { code: 'ok' } as unknown as ReturnType<ISaveSlicePort['write']>;
        },
    } as ISaveSlicePort & { writes: number; data: Record<string, unknown> };
}

function mentor(id: string, gender: 'male' | 'female', friendLv: number, extra: Partial<KaimengMentorProfile> = {}): KaimengMentorProfile {
    return { id, name: '名師' + id, gender, friendLv, shimenId: 'shimen-' + id, shimenName: '門' + id, ...extra };
}

const CANDIDATES: KaimengMentorProfile[] = [
    mentor('m1', 'male', 3),
    mentor('f1', 'female', 3),
    mentor('f2', 'female', 3, { exemptKind: 'HOUSE_HEAD' }),
    mentor('m2', 'male', 1),
    mentor('f3', 'female', 3),
];

const FULL_ROSTER: RosterMentorEntry[] = [
    { id: 'm1', gender: 'male', available: true },
    { id: 'f1', gender: 'female', available: true },
    { id: 'f2', gender: 'female', available: true },
    { id: 'm2', gender: 'male', available: true },
    { id: 'f3', gender: 'female', available: true },
];

function child(overrides: Partial<KaimengChildInfo> = {}): KaimengChildInfo {
    return {
        childId: 'kid1',
        displayName: '阿丑',
        surname: '曹',
        givenName: '丑',
        age: 6,
        year: 1,
        round: KAIMENG_ROUND,
        compatSymbol: '◎',
        ...overrides,
    };
}

function picked(overrides: Partial<KaimengSelection> = {}): KaimengSelection {
    return { mentorAId: 'm1', mentorBId: 'f1', chosenSide: 'A', policy: 'steady', ...overrides };
}

function vm(c: KaimengChildInfo, selection: KaimengSelection, slice: ISaveSlicePort, roster: RosterMentorEntry[] = FULL_ROSTER) {
    return kaimengViewModel({ child: c, candidates: CANDIDATES, roster, saveSlice: slice, selection, t });
}

/** 假宿主：記錄按鈕 binding，並模擬 node.active 與 apply。 */
function fakeHost() {
    const bindings: { buttonId: string; handler: () => void }[] = [];
    const host = {
        node: { active: false },
        binder: null,
        lastView: null as KaimengPopupView | null,
    };
    const click = (id: string) => {
        const b = bindings.find((x) => x.buttonId === id);
        if (!b) throw new Error('no binding ' + id);
        b.handler();
    };
    return { host, bindings, click, mount: async (list: { buttonId: string; handler: () => void }[]) => { bindings.push(...list); return host; } };
}

function buildPopup(slice: ISaveSlicePort, opts: { child?: KaimengChildInfo | null; roster?: RosterMentorEntry[]; silver?: number } = {}) {
    const fake = fakeHost();
    const stats = { toasts: [] as string[], persisted: 0, performed: [] as string[], spent: 0, refunded: 0, payAccept: true };
    const popup = new KaimengPopupController({
        mountHost: fake.mount,
        apply: (host, view) => { host.lastView = view; },
        t,
        child: () => (opts.child === undefined ? child() : opts.child),
        candidates: () => CANDIDATES,
        roster: () => opts.roster ?? FULL_ROSTER,
        saveSlice: slice,
        silver: () => opts.silver ?? 1000,
        payFee: async (amount) => { if (!stats.payAccept) return false; stats.spent += amount; return true; },
        refundFee: async (amount) => { stats.refunded += amount; stats.spent -= amount; return true; },
        persist: async () => { stats.persisted++; },
        toast: (m) => { stats.toasts.push(m); },
        onPerformed: (id) => { stats.performed.push(id); },
    });
    return { popup, fake, stats };
}

export function createKaimengFlowControllerSuite(): TestSuite {
    const suite = new TestSuite('KaimengFlowController');

    suite.test('資格：到 12 回合且未開蒙才算到期；已開蒙或未到期都不到期', () => {
        const slice = memorySlice();
        assert.isFalse(kaimengDue({ childId: 'kid1', round: KAIMENG_ROUND - 1 }, slice), '11 回合未到');
        assert.isTrue(kaimengDue({ childId: 'kid1', round: KAIMENG_ROUND }, slice), '12 回合到期');
        const done = memorySlice({ kaimeng: { kid1: { childId: 'kid1', year: 1, mentorAId: 'm1', mentorBId: 'f1', chosenMentorId: 'm1', chosenSide: 'A', policy: 'steady', chosenShimenId: 'shimen-m1' } } });
        assert.isFalse(kaimengDue({ childId: 'kid1', round: 20 }, done), '一生一次');
    });

    suite.test('不預設：初始選擇全空，預覽與確認皆不可用，傳承師欄顯示未選', () => {
        const slice = memorySlice();
        const model = vm(child(), { ...EMPTY_KAIMENG_SELECTION }, slice);
        assert.equals('pick', model.state);
        assert.isFalse(model.canConfirm);
        assert.equals(null, model.preview, '未選兩位傳承師不算預覽');
        assert.isFalse(model.view.enabled.btnKaimengConfirm);
        assert.isTrue(model.view.texts.kaimengMentorALabel.endsWith(t('ui.kaimeng.mentor_none')), 'A 格顯示未選');
        assert.isTrue(model.view.texts.kaimengNote === t('ui.kaimeng.hint_pick'));
        assert.equals(null, resolveKaimengPair(CANDIDATES, EMPTY_KAIMENG_SELECTION));
    });

    suite.test('問道未選：兩位傳承師齊全時仍是 pick，預覽已算束脩與占用，確認不可按', () => {
        const slice = memorySlice();
        const model = vm(child(), picked({ chosenSide: null, policy: null }), slice);
        assert.equals('pick', model.state);
        assert.isFalse(model.canConfirm);
        assert.isTrue(model.preview !== null && model.preview.gate.ok, '守門通過');
        assert.equals(160, model.preview?.feeSilverDue, '兩位皆非免費，80×2');
        assert.equals(t('ui.kaimeng.policy_unset'), model.view.texts.kaimengPreviewBody.split('\n').slice(-1)[0]);
    });

    suite.test('可確認：選齊後為 ready，束脩扣除免束脩的家主，預覽文字帶入數字', () => {
        const slice = memorySlice();
        const ready = vm(child(), picked({ mentorAId: 'm1', mentorBId: 'f2' }), slice);
        assert.equals('ready', ready.state);
        assert.isTrue(ready.canConfirm);
        assert.equals(80, ready.preview?.feeSilverDue, '家主免束脩，只收一位');
        assert.isTrue(ready.view.texts.kaimengPreviewBody.includes('束脩 80 銀兩'), '預覽含束脩');
        assert.isTrue(ready.view.texts.kaimengPreviewBody.includes('免束脩 1 位'), '預覽含免束脩人數');
        assert.isTrue(ready.view.enabled.btnKaimengConfirm);
    });

    suite.test('缺人延後：名冊只剩女性，state 為 deferred，不可同性別補位，確認不可按', () => {
        const slice = memorySlice();
        const roster = FULL_ROSTER.map((e) => (e.gender === 'male' ? { ...e, available: false } : e));
        const model = vm(child(), picked(), slice, roster);
        assert.equals('deferred', model.state);
        assert.isFalse(model.canConfirm);
        assert.isTrue(model.view.texts.kaimengNote.includes(t('ui.kaimeng.gender_male')), '提示缺男性');
    });

    suite.test('已開蒙不可重複：有紀錄時 state 為 done，所有選擇與確認皆鎖住', () => {
        const slice = memorySlice({ kaimeng: { kid1: { childId: 'kid1', year: 1, mentorAId: 'm1', mentorBId: 'f1', chosenMentorId: 'm1', chosenSide: 'A', policy: 'steady', chosenShimenId: 'shimen-m1' } } });
        const model = vm(child(), picked(), slice);
        assert.equals('done', model.state);
        assert.isFalse(model.canConfirm);
        assert.isFalse(model.view.enabled.btnKaimengMentorA);
        assert.isFalse(model.view.enabled.btnKaimengSideA);
        assert.isFalse(model.view.enabled.btnKaimengPolicySteady);
        assert.equals(t('ui.kaimeng.state_done'), model.view.texts.kaimengNote);
    });

    suite.test('未到 12 回合：state 為 not-eligible，不可操作', () => {
        const model = vm(child({ round: KAIMENG_ROUND - 1 }), picked(), memorySlice());
        assert.equals('not-eligible', model.state);
        assert.isFalse(model.canConfirm);
        assert.isFalse(model.view.enabled.btnKaimengConfirm);
    });

    suite.test('守門：同一人、同性別、友誼不足、年上限各自回報對應的提示', () => {
        const slice = memorySlice();
        const same = vm(child(), picked({ mentorAId: 'm1', mentorBId: 'm1' }), slice);
        assert.equals('gate-blocked', same.state);
        assert.equals(t('ui.kaimeng.gate.same_mentor'), same.view.texts.kaimengNote);

        const sameGender = vm(child(), picked({ mentorAId: 'f1', mentorBId: 'f3' }), slice);
        assert.equals(t('ui.kaimeng.gate.same_gender_pair'), sameGender.view.texts.kaimengNote);

        const lowFriend = vm(child(), picked({ mentorAId: 'f1', mentorBId: 'm2' }), slice);
        assert.equals(t('ui.kaimeng.gate.friendship_low'), lowFriend.view.texts.kaimengNote);

        const full = memorySlice({ kaimengByYear: { '1': 3 } });
        const yearly = vm(child(), picked(), full);
        assert.equals(t('ui.kaimeng.gate.yearly_limit'), yearly.view.texts.kaimengNote);
        assert.isFalse(yearly.canConfirm);
    });

    suite.test('切換候選：null → 候選 → … → null 循環，且排除另一格已選的人', () => {
        assert.equals('m1', nextKaimengMentorId(CANDIDATES, null, 1, null));
        assert.equals(null, nextKaimengMentorId(CANDIDATES, 'f3', 1, null), '循環回到未選');
        assert.equals('f2', nextKaimengMentorId(CANDIDATES, 'm1', 1, 'f1'), '另一格的 f1 被跳過');
        const seq: (string | null)[] = [];
        let cur: string | null = null;
        for (let i = 0; i < 6; i++) {
            cur = nextKaimengMentorId(CANDIDATES, cur, 1, 'f1');
            seq.push(cur);
        }
        assert.equals(['m1', 'f2', 'm2', 'f3', null, 'm1'].join('|'), seq.join('|'), '循環含未選，且不含另一格的 f1');
    });

    suite.test('確認寫入：選齊後 confirm 寫入 lineage 分區、存檔、通知宿主、關窗', async () => {
        const slice = memorySlice();
        const { popup, fake, stats } = buildPopup(slice);
        await popup.mount();
        assert.isTrue(popup.open());
        assert.isTrue(fake.host.node.active);
        assert.equals(null, popup.selection.mentorAId, '開窗不預設');
        popup.cycleMentor('A', 1);
        popup.cycleMentor('B', 1);
        popup.cycleMentor('B', 1);
        assert.equals('m1', popup.selection.mentorAId);
        assert.equals('f2', popup.selection.mentorBId, '乙格跳過甲格的 m1，停在第二位');
        popup.chooseSide('B');
        popup.choosePolicy('risk');
        await popup.confirm();
        const stored = (slice.data[SHARED_BASE_SAVE_KEYS.lineage] as LineageSaveSlice).kaimeng.kid1;
        assert.isTrue(stored !== undefined, '寫入紀錄');
        assert.equals('risk', stored?.policy);
        assert.equals('f2', stored?.chosenMentorId);
        assert.equals(1, stats.persisted);
        assert.equals('kid1', stats.performed.join('|'), '通知宿主一次');
        assert.isFalse(fake.host.node.active, '成功後關窗');
        assert.isTrue(stats.toasts[0]?.includes('阿丑'), '成功提示');
    });

    suite.test('束脩：成功時依預覽扣銀兩；銀兩不足不寫入、不扣款', async () => {
        const run = async (silver: number) => {
            const slice = memorySlice();
            const built = buildPopup(slice, { silver });
            await built.popup.mount();
            built.popup.open();
            built.popup.cycleMentor('A', 1);
            built.popup.cycleMentor('B', 1);
            built.popup.chooseSide('A');
            built.popup.choosePolicy('steady');
            await built.popup.confirm();
            return { slice, stats: built.stats };
        };
        const rich = await run(1000);
        assert.equals(1, rich.slice.writes);
        assert.isTrue(rich.stats.spent > 0, '有收束脩');
        const poor = await run(0);
        assert.equals(0, poor.slice.writes, '銀兩不足不寫');
        assert.equals(0, poor.stats.spent);
    });

    suite.test('先扣款後寫入：權威端拒絕扣款時不寫紀錄、不通知宿主', async () => {
        const slice = memorySlice();
        const built = buildPopup(slice);
        built.stats.payAccept = false;
        await built.popup.mount();
        built.popup.open();
        built.popup.cycleMentor('A', 1);
        built.popup.cycleMentor('B', 1);
        built.popup.chooseSide('A');
        built.popup.choosePolicy('steady');
        await built.popup.confirm();
        assert.equals(0, slice.writes, '扣款被拒就不寫');
        assert.equals(0, built.stats.refunded, '沒扣就不退');
        assert.equals(0, built.stats.performed.length, '不通知宿主');
        assert.isTrue(built.stats.toasts.some((m) => m.includes('銀兩')), '提示銀兩不足');
    });

    suite.test('寫入失敗時退還已扣束脩，不留下免費開蒙', async () => {
        const failing = memorySlice();
        failing.write = (() => ({ code: 'fail' } as unknown as ReturnType<ISaveSlicePort['write']>)) as typeof failing.write;
        const built = buildPopup(failing);
        await built.popup.mount();
        built.popup.open();
        built.popup.cycleMentor('A', 1);
        built.popup.cycleMentor('B', 1);
        built.popup.chooseSide('A');
        built.popup.choosePolicy('steady');
        await built.popup.confirm();
        assert.isTrue(built.stats.refunded > 0, '有先扣款再退款');
        assert.equals(0, built.stats.spent, '退還後淨扣為 0');
        assert.equals(0, built.stats.persisted, '失敗不存檔');
    });

    suite.test('未選齊按確認不寫入；缺人延後時也不寫入', async () => {
        const slice = memorySlice();
        const { popup, stats } = buildPopup(slice);
        await popup.mount();
        popup.open();
        popup.cycleMentor('A', 1);
        await popup.confirm();
        assert.equals(0, slice.writes, '未選齊不寫');
        assert.equals(0, stats.persisted);

        const roster = FULL_ROSTER.map((e) => (e.gender === 'female' ? { ...e, available: false } : e));
        const deferredSlice = memorySlice();
        const deferred = buildPopup(deferredSlice, { roster });
        await deferred.popup.mount();
        deferred.popup.open();
        deferred.popup.cycleMentor('A', 1);
        deferred.popup.cycleMentor('B', 1);
        deferred.popup.cycleMentor('B', 1);
        deferred.popup.chooseSide('A');
        deferred.popup.choosePolicy('steady');
        await deferred.popup.confirm();
        assert.equals(0, deferred.stats.persisted, '缺人不寫');
        assert.equals(0, deferred.stats.performed.length);
        // 缺人延後時開窗只准多寫「起算時間」：不得有開蒙結果、不扣款，其他欄位不變
        const stored = deferredSlice.data[SHARED_BASE_SAVE_KEYS.lineage] as LineageSaveSlice | undefined;
        assert.equals(12, stored?.kaimengDeferredSince?.kid1, '起算時間寫入');
        assert.equals(undefined, stored?.kaimeng.kid1, '不寫開蒙結果');
        assert.equals(0, deferred.stats.spent, '不扣款');
        assert.equals(undefined, stored?.kaimengByYear['1'], '其他欄位不變');
    });

    suite.test('缺人延後：重複開窗不重設起算時間', async () => {
        const slice = memorySlice({ kaimengDeferredSince: { kid1: 5 } } as Partial<LineageSaveSlice>);
        const roster = FULL_ROSTER.map((e) => (e.gender === 'female' ? { ...e, available: false } : e));
        const { popup } = buildPopup(slice, { roster, child: child({ round: 13 }) });
        await popup.mount();
        popup.open();
        popup.open();
        const stored = slice.data[SHARED_BASE_SAVE_KEYS.lineage] as LineageSaveSlice;
        assert.equals(5, stored.kaimengDeferredSince?.kid1, '起算時間保留為 5');
    });

    suite.test('學府先生觀禮：缺人滿一季才提供；未滿一季仍延後', () => {
        const roster = FULL_ROSTER.map((e) => (e.gender === 'female' ? { ...e, available: false } : e));
        const notYet = memorySlice({ kaimengDeferredSince: { kid1: 5 } } as Partial<LineageSaveSlice>);
        assert.equals('deferred', vm(child(), { ...EMPTY_KAIMENG_SELECTION }, notYet, roster).state, '12-5=7 未滿一季');
        const due = memorySlice({ kaimengDeferredSince: { kid1: 3 } } as Partial<LineageSaveSlice>);
        const model = vm(child(), picked({ mentorBId: 'academy-observer-female' }), due, roster);
        assert.equals('ready', model.state, '12-3=9 滿一季，學府先生可選');
        assert.isTrue(model.view.texts.kaimengPreviewBody.includes(t('ui.kaimeng.observer_note')), '預覽先說明無夥伴加成');
    });

    suite.test('學府先生觀禮：不能選為拜師的一方，擋下且不扣款', async () => {
        const roster = FULL_ROSTER.map((e) => (e.gender === 'female' ? { ...e, available: false } : e));
        const slice = memorySlice({ kaimengDeferredSince: { kid1: 3 } } as Partial<LineageSaveSlice>);
        const { popup, stats } = buildPopup(slice, { roster });
        await popup.mount();
        popup.open();
        popup.cycleMentor('A', 1);
        for (let i = 0; i < 10 && popup.selection.mentorBId !== 'academy-observer-female'; i++) popup.cycleMentor('B', 1);
        popup.chooseSide('B');
        popup.choosePolicy('steady');
        await popup.confirm();
        assert.equals(0, stats.spent, '不扣款');
        assert.equals(0, stats.persisted, '不寫入');
        assert.isTrue(stats.toasts.includes(t('ui.kaimeng.fail.observer_side')), '提示只能觀禮');
    });

    suite.test('學府先生觀禮：確認後照常扣束脩、寫紀錄，且不計次數不進稱號', async () => {
        const roster = FULL_ROSTER.map((e) => (e.gender === 'female' ? { ...e, available: false } : e));
        const slice = memorySlice({ kaimengDeferredSince: { kid1: 3 } } as Partial<LineageSaveSlice>);
        const { popup, stats } = buildPopup(slice, { roster });
        await popup.mount();
        popup.open();
        popup.cycleMentor('A', 1);
        for (let i = 0; i < 10 && popup.selection.mentorBId !== 'academy-observer-female'; i++) popup.cycleMentor('B', 1);
        popup.chooseSide('A');
        popup.choosePolicy('steady');
        await popup.confirm();
        assert.equals(1, stats.persisted, '寫入一次');
        assert.isTrue(stats.spent > 0, '照常扣束脩');
        const stored = slice.data[SHARED_BASE_SAVE_KEYS.lineage] as LineageSaveSlice;
        assert.equals('academy-observer-female', stored.kaimeng.kid1?.mentorBId, '紀錄含學府先生');
        assert.equals(undefined, stored.teachLifetime['academy-observer-female'], '學府先生不計次數');
    });

    suite.test('已開蒙不可重複：第二次開窗為 done，確認不寫入', async () => {
        const slice = memorySlice();
        const first = buildPopup(slice);
        await first.popup.mount();
        first.popup.open();
        first.popup.cycleMentor('A', 1);
        first.popup.cycleMentor('B', 1);
        first.popup.cycleMentor('B', 1);
        first.popup.chooseSide('A');
        first.popup.choosePolicy('steady');
        await first.popup.confirm();
        const writesAfterFirst = slice.writes;

        const again = buildPopup(slice);
        await again.popup.mount();
        again.popup.open();
        assert.equals('done', kaimengViewModel({ child: child(), candidates: CANDIDATES, roster: FULL_ROSTER, saveSlice: slice, selection: { ...EMPTY_KAIMENG_SELECTION }, t }).state);
        again.popup.cycleMentor('A', 1);
        again.popup.chooseSide('A');
        again.popup.choosePolicy('steady');
        await again.popup.confirm();
        assert.equals(writesAfterFirst, slice.writes, '不重複寫入');
        assert.equals(0, again.stats.performed.length);
    });

    suite.test('開窗重設：再次開窗不沿用上次的選擇；無對象時不開窗', async () => {
        const slice = memorySlice();
        const { popup, fake } = buildPopup(slice);
        await popup.mount();
        popup.open();
        popup.cycleMentor('A', 1);
        popup.chooseSide('A');
        popup.open();
        assert.equals(null, popup.selection.mentorAId, '重開清空');
        assert.equals(null, popup.selection.chosenSide);

        const none = buildPopup(slice, { child: null });
        await none.popup.mount();
        assert.isFalse(none.popup.open(), '沒有對象不開');
        assert.isFalse(none.fake.host.node.active);
    });

    suite.test('守門不過：確認被擋、不寫入，窗口保留並顯示年上限原因', async () => {
        const slice = memorySlice({ kaimengByYear: { '1': 3 } });
        const { popup, stats } = buildPopup(slice);
        await popup.mount();
        popup.open();
        popup.cycleMentor('A', 1);
        popup.cycleMentor('B', 1);
        popup.cycleMentor('B', 1);
        popup.chooseSide('A');
        popup.choosePolicy('steady');
        await popup.confirm();
        assert.equals(0, slice.writes, '守門不過不寫');
        assert.equals(0, stats.performed.length);
        assert.equals(0, stats.toasts.length, '按鈕不可按，確認直接返回');
        assert.isTrue(popup.host?.node.active === true, '窗口保留，玩家可看到原因');
    });

    suite.test('版面對照：每個 view 節點 id 都存在於 kaimeng-main 版面，並有對應按鈕與螢幕引用', () => {
        const layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/ui-spec/layouts/kaimeng-main.json'), 'utf8')) as { root: unknown };
        const ids = new Set<string>();
        const walk = (node: unknown) => {
            if (!node || typeof node !== 'object') return;
            const n = node as { id?: string; children?: unknown[] };
            if (n.id) ids.add(n.id);
            for (const c of n.children ?? []) walk(c);
        };
        walk(layout.root);
        const screen = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/ui-spec/screens/kaimeng-screen.json'), 'utf8')) as { layout: string; skin: string };
        assert.equals('kaimeng-main', screen.layout);
        assert.equals('kaimeng-default', screen.skin);

        const scenarios: { model: ReturnType<typeof kaimengViewModel> }[] = [
            { model: vm(child(), { ...EMPTY_KAIMENG_SELECTION }, memorySlice()) },
            { model: vm(child(), picked(), memorySlice()) },
            { model: vm(child(), picked({ mentorAId: 'm1', mentorBId: 'm1' }), memorySlice()) },
            { model: vm(child(), picked(), memorySlice({ kaimeng: { kid1: { childId: 'kid1', year: 1, mentorAId: 'm1', mentorBId: 'f1', chosenMentorId: 'm1', chosenSide: 'A', policy: 'steady', chosenShimenId: 'shimen-m1' } } })) },
        ];
        for (const { model } of scenarios) {
            for (const key of [...Object.keys(model.view.texts), ...Object.keys(model.view.actives), ...Object.keys(model.view.enabled)]) {
                assert.isTrue(ids.has(key), '版面缺少節點 ' + key);
            }
        }
        for (const btn of ['btnKaimengMentorA', 'btnKaimengMentorB', 'btnKaimengSideA', 'btnKaimengSideB', 'btnKaimengPolicySteady', 'btnKaimengPolicyRisk', 'btnKaimengPolicyOdd', 'btnKaimengConfirm', 'btnKaimengClose']) {
            assert.isTrue(ids.has(btn), '按鈕缺少 ' + btn);
        }
    });

    suite.test('四語系：ui.kaimeng.* 鍵四檔齊全、非空，且無「AI」「系統」字樣', () => {
        const keySets = LOCALES.map((loc) => Object.keys(loadDict(loc)).filter((k) => k.startsWith('ui.kaimeng.')).sort());
        for (let i = 1; i < keySets.length; i++) {
            assert.equals(keySets[0].join('|'), keySets[i].join('|'), '四語系鍵一致：' + LOCALES[i]);
        }
        assert.isTrue(keySets[0].length >= 30, '鍵數足夠');
        for (const loc of LOCALES) {
            const dict = loadDict(loc);
            for (const key of keySets[0]) {
                const value = dict[key];
                assert.isTrue(typeof value === 'string' && value.length > 0, `${loc} ${key} 非空`);
                assert.isFalse(/AI|系統/.test(value), `${loc} ${key} 不可出現 AI／系統`);
            }
        }
        const source = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/core/KaimengFlowController.ts'), 'utf8');
        const used = new Set<string>();
        for (const m of source.matchAll(/'(ui\.kaimeng\.[a-z_.]+)'/g)) used.add(m[1]);
        for (const policy of ['steady', 'risk', 'odd']) used.add('ui.kaimeng.policy.' + policy);
        for (const key of used) {
            if (key.endsWith('.')) continue; // 前綴字串（'ui.kaimeng.policy.' + policy）
            assert.isTrue(ZH[key] !== undefined, '源碼用到但 zh-TW 缺少 ' + key);
        }
    });

    return suite;
}
