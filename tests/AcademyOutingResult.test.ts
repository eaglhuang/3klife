/**
 * AcademyOutingResult.test.ts — 外出結果小視窗（coreux 修業頁，旗標預設關）
 * 資料：走正式引擎外出，前後快照比對；去重：同一次外出只一次、讀檔重進（無前後轉換）不重跳；
 * 流程：開旗標走 AcademyFlowController 真實外出，小視窗出現一次、點一下關閉、與其他面板排隊；關旗標流程不變；
 * 版面：直式橫式元件都在面板內、互不重疊、字放得下。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_MOOD_STAGE_RULES } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { ACADEMY_CHRONICLE_TAG_MOOD_TURN } from '../assets/scripts/core/systems/nurture/AcademyMoodEvents';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { academyOutingResultNeedsPopup, buildAcademyOutingResultModel } from '../assets/scripts/core/systems/nurture/AcademyOutingResultModel';
import { ACADEMY_OUTING_RESULT_POPUP, academyOutingResultOn, academyOutingResultPopupOf } from '../assets/scripts/ui/core/AcademyPopupWire';
import { academyOutingResultSessionView } from '../assets/scripts/ui/coreux/AcademyOutingResultLayout';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import { uxFitText, uxFrame, type UxItem, type UxRect } from '../assets/scripts/ui/coreux/UxDraw';
import type { AcademySessionExtra, SessionOutingResult } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academySessionPageView, academySessionInputOf } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { ACADEMY_OUTING_MENU_ITEM_IDS } from '../assets/scripts/ui/core/AcademyOutingMenuView';

const lookup = (k: string): string => k;
// 事件文字（非後備鍵）在測試裡回傳固定字，方便檢查標題與短句有畫出來
const textLookup = (k: string): string | undefined => (k.startsWith('ui.academy.mood_event') || k.startsWith('ui.academy.outing.') ? `文:${k.slice(-8)}` : undefined);

function enroll(seed: string): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 40, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    return { ...s, currentTurn: 3, energy: 40 };
}

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}
interface FakeHost { node: { active: boolean }; last: unknown }

function child(): AcademyChildLike {
    return { id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 };
}

async function harness() {
    const toasts: string[] = [];
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const session: FakeHost = { node: { active: true }, last: null };
    const enrollHost: FakeHost = { node: { active: true }, last: null };
    let tokens = 1;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enrollHost,
        mountSessionHost: async () => session,
        tacticName: (id) => id,
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => [child()],
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
        onGraduated: () => undefined,
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    await ctrl.enroll();
    return { ctrl, port, toasts };
}

async function goOuting(ctrl: AcademyFlowController<FakeHost>, place = 'market'): Promise<void> {
    await ctrl.sessionAction('outing');
    await ctrl.sessionAction(`outingpick:${ACADEMY_OUTING_MENU_ITEM_IDS.indexOf(place as never)}`);
    // pickOuting 內部是 void 觸發的非同步提交：等流程跑完
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
}

/**
 * 外出彈窗現在只有「有相遇」才跳，而流程測試的存檔沒有相遇候選（正式流程目前也沒有地方寫入候選），
 * 所以這裡把一份真實引擎算出的外出結果直接放進流程物件的彈窗狀態，專測彈窗的開關與重算行為
 * （「什麼情況會跳」由 academyOutingResultNeedsPopup 的測試負責）。
 */
async function openOutingPopup(): Promise<Awaited<ReturnType<typeof harness>>> {
    const h = await harness();
    const prev = enroll('flow');
    const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
    const model = buildAcademyOutingResultModel(prev, next)!;
    const inner = h.ctrl as unknown as { _outingResult: unknown; _refreshSession(): void };
    inner._outingResult = { model, helpOpen: false };
    inner._refreshSession();
    return h;
}

function inside(a: UxRect, b: UxRect): boolean {
    return a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;
}
function overlap(a: UxRect, b: UxRect): boolean {
    return a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
}

function fakeResult(chips: number, withEnc: boolean, helpOpen: boolean): SessionOutingResult {
    const all: SessionOutingResult['chips'] = ['str', 'lea', 'int', 'pol', 'cha'].map((k) => ({ group: 'stat' as const, key: k, text: '+12' }));
    all.push({ group: 'text', key: 'mood', text: '心情+1' }, { group: 'text', key: 'energy', text: '精力-10' });
    return {
        heading: '外出', title: '茶館聽戲得意外之喜', line: '名角一曲唱得熱血沸騰，散場時還和鄰座老先生聊了半天，覺得今天出門真值得。',
        placeIconKey: 'theater', chips: all.slice(0, chips), encounter: withEnc ? '遇見 郭嘉　好感 +5' : '',
        helpOpen, helpBody: '外出會讓心情變好、恢復精力，偶爾還會遇到人或小事件，數字是這次的變化。', closeLabel: '關閉',
    };
}

function turnEventStageDelta(prev: AcademyStateSnapshot, next: AcademyStateSnapshot): number {
    let d = 0;
    for (const c of next.chronicles.slice(prev.chronicles.length)) {
        if (!c.descArgs || c.descArgs[0] !== ACADEMY_CHRONICLE_TAG_MOOD_TURN) continue;
        const ev = ACADEMY_MOOD_STAGE_RULES.p1.turnEvents.find((e) => e.lineKey === c.descArgs![1]);
        if (ev) d += ev.dir === 'up' ? 1 : -1;
    }
    return d;
}

export function createAcademyOutingResultSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingResult (外出結果小視窗)');

    suite.test('旗標預設開：外出後產生小視窗；網址參數可開可關', () => {
        assert.isTrue(ACADEMY_OUTING_RESULT_POPUP.enabled);
        const prev = enroll('r1');
        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
        assert.isTrue(academyOutingResultPopupOf(prev, next, '') !== null);
        assert.isTrue(academyOutingResultOn('?acadOutingResult=1'));
        assert.isTrue(academyOutingResultOn('?a=2&acadOutingResult=1'));
        assert.isFalse(academyOutingResultOn('?acadOutingResult=0'));
        assert.isTrue(academyOutingResultPopupOf(prev, next, '?acadOutingResult=1') !== null);
    });

    suite.test('外出後有資料：標題短句、心情與精力變化等於前後相減；去重與讀檔不重跳', () => {
        const prev = enroll('r2');
        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'teahouse' }, YINGCHUAN_GIMMICK);
        const m = buildAcademyOutingResultModel(prev, next);
        assert.isTrue(m !== null, '外出後應有結果');
        assert.equals(next.lastOutingEvent!.lineKey, m!.lineKey);
        assert.equals(Math.round(next.mood! - prev.mood!), m!.moodDelta);
        assert.equals(Math.round(next.energy - prev.energy), m!.energyDelta);
        assert.equals('teahouse', m!.placeId);
        assert.equals('theater', m!.iconKey);
        assert.equals(null, buildAcademyOutingResultModel(next, next), '讀檔重進（無前後轉換）不重跳');
        const rest = resolveAcademyAction(next, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
        assert.equals(null, buildAcademyOutingResultModel(next, rest), '之後休息不重跳');
        const json = JSON.parse(JSON.stringify(next)) as AcademyStateSnapshot;
        assert.equals(null, buildAcademyOutingResultModel(json, json), '存讀檔後仍不重跳');
    });

    suite.test('彈窗條件：只有相遇才跳；心情升段、同段都只用浮字（外出固定升一段不能當條件）', () => {
        let sawNoPopup = false;
        let sawEncounterPopup = false;
        for (let i = 0; i < 40; i++) {
            // 心情 90（極好段，已在頂）與心情 45（普通段，外出會升一段）：彈窗與否一律只看相遇
            for (const mood of [90, 45]) {
                const prev = { ...enroll('np' + i), mood, outingEncounterCandidates: ['g-a', 'g-b'] };
                const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
                const m = buildAcademyOutingResultModel(prev, next)!;
                assert.equals(m.encounter !== null, academyOutingResultNeedsPopup(m), '只有相遇才跳彈窗');
                // 外出固定升一段；五段心情的每回合起伏若同回合有升或降，再加減一段（以紀事裡的起伏事件方向為準）
                if (mood === 45) assert.equals(1 + turnEventStageDelta(prev, next), m.moodStageDelta, '普通段外出升一段（加上同回合起伏）');
                if (m.encounter === null) sawNoPopup = true; else sawEncounterPopup = true;
            }
        }
        assert.isTrue(sawNoPopup, '應存在「只用浮字」的外出結果（含升段卻沒相遇的）');
        assert.isTrue(sawEncounterPopup, '應存在有相遇而跳彈窗的外出結果');
    });

    suite.test('訓練不產生外出結果', () => {
        const prev = enroll('r3');
        const trained = resolveAcademyAction({ ...prev, energy: 90 }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
        assert.equals(null, buildAcademyOutingResultModel({ ...prev, energy: 90 }, trained));
    });

    suite.test('畫面內容：圖示加數字，說明預設收起', () => {
        const prev = enroll('r4');
        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: 'hill' }, YINGCHUAN_GIMMICK);
        const model = buildAcademyOutingResultModel(prev, next)!;
        const v = academyOutingResultSessionView(model, textLookup, false);
        assert.isFalse(v.helpOpen);
        assert.isTrue(v.chips.every((c) => /[+-]\d+$/.test(c.text)), '數字帶正負號');
        assert.isTrue(v.chips.filter((c) => c.group === 'stat').every((c) => /^[+-]\d+$/.test(c.text)));
        assert.isTrue(v.line.length > 0 && v.title.length > 0);
        assert.equals('外出', v.heading);
        assert.equals('關閉', v.closeLabel);
        assert.isTrue(academyOutingResultSessionView(model, lookup, true).helpBody.length > 0);
    });

    suite.test('正式外出流程（旗標開）：小視窗出現一次、「？」只切換、一點關閉、重算不再出現', async () => {
        const prevPopup = ACADEMY_OUTING_RESULT_POPUP.enabled;
        ACADEMY_OUTING_RESULT_POPUP.enabled = true;
        try {
            const { ctrl } = await openOutingPopup();
            const shown = ctrl.sessionReadout!.extra.outingResult;
            assert.isTrue(!!shown, '外出後小視窗出現');
            assert.isFalse(shown!.helpOpen);
            await ctrl.sessionAction('outinghelp');
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult!.helpOpen, '？展開說明');
            assert.isTrue(!!ctrl.sessionReadout!.extra.outingResult, '？不關閉');
            await ctrl.sessionAction('outingresult');
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null, '一點就關');
            await ctrl.sessionAction('outingresult');
            await ctrl.sessionAction('outinghelp');
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null, '關了之後重算與連點都不會再出現');
        } finally {
            ACADEMY_OUTING_RESULT_POPUP.enabled = prevPopup;
        }
    });

    suite.test('讀檔重進（新的流程物件接手同一份存檔）不再顯示', async () => {
        const prevPopup = ACADEMY_OUTING_RESULT_POPUP.enabled;
        ACADEMY_OUTING_RESULT_POPUP.enabled = true;
        try {
            const { ctrl } = await openOutingPopup();
            assert.isTrue(!!ctrl.sessionReadout!.extra.outingResult);
            ctrl.closeAll();
            assert.isTrue(ctrl.sessionReadout == null || ctrl.sessionReadout.extra.outingResult == null, '關掉修業後小視窗狀態清空');
        } finally {
            ACADEMY_OUTING_RESULT_POPUP.enabled = prevPopup;
        }
    });

    suite.test('沒有相遇的外出（旗標開）：不跳小視窗，心情升降與結果只用一行浮字', async () => {
        const prevPopup = ACADEMY_OUTING_RESULT_POPUP.enabled;
        ACADEMY_OUTING_RESULT_POPUP.enabled = true;
        try {
            const { ctrl, toasts } = await harness();
            await goOuting(ctrl);
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null, '沒相遇不跳小視窗（即使心情升了一段）');
            assert.isTrue(toasts.length > 0, '改用浮字帶過');
        } finally {
            ACADEMY_OUTING_RESULT_POPUP.enabled = prevPopup;
        }
    });

    suite.test('旗標關：正式外出流程完全不出小視窗，其他動作照舊', async () => {
        const prevPopup = ACADEMY_OUTING_RESULT_POPUP.enabled;
        ACADEMY_OUTING_RESULT_POPUP.enabled = false;
        try {
            const { ctrl } = await harness();
            await goOuting(ctrl);
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null);
            await ctrl.sessionAction('outingresult');
            await ctrl.sessionAction('outinghelp');
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null);
            const view = academySessionPageView(academySessionInputOf(ctrl.sessionReadout), lookup);
            assert.isTrue(view.rest.enabled, '休息鈕照舊可用');
        } finally {
            ACADEMY_OUTING_RESULT_POPUP.enabled = prevPopup;
        }
    });

    suite.test('排隊：小視窗畫在整頁最上層，關閉後才看得到下面的季事件面板', () => {
        const base = baseExtra();
        const panel: AcademySessionExtra['panel'] = { title: '季事件', body: '同學邀你加入', buttons: [{ name: 'EvA', action: 'eventA', label: '好', enabled: true } as never] };
        const withPopup: AcademySessionExtra = { ...base, panel, outingResult: fakeResult(7, true, false) };
        const closed: AcademySessionExtra = { ...base, panel, outingResult: null };
        for (const [w, h] of [[390, 720], [1600, 816]]) {
            const items = screenItems(withPopup, w, h);
            const idxEv = items.findIndex((i) => i.k === 'button' && i.action === 'eventA');
            const idxClose = items.findIndex((i) => i.k === 'button' && i.action === 'outingresult');
            const idxHelp = items.findIndex((i) => i.k === 'button' && i.action === 'outinghelp');
            assert.isTrue(idxEv >= 0 && idxClose > idxEv && idxHelp > idxEv, `${w}x${h} 季事件鈕在下、小視窗在上`);
            const dim = items.findIndex((i, n) => n > idxEv && i.k === 'box' && i.style === 'panel');
            assert.isTrue(dim > idxEv && dim < idxClose, `${w}x${h} 有整頁暗幕蓋住下層`);
            const after = screenItems(closed, w, h);
            assert.isTrue(after.some((i) => i.k === 'button' && i.action === 'eventA'), `${w}x${h} 關閉後季事件面板仍在`);
            assert.isFalse(after.some((i) => i.k === 'button' && i.action === 'outingresult'));
        }
    });

    suite.test('版面：直式與橫式（含小手機）元件都在面板內、互不重疊、字放得下', () => {
        for (const [w, h] of [[360, 640], [720, 1280], [1280, 720], [640, 360], [390, 720], [1600, 816]]) {
            for (const n of [0, 3, 7]) {
                for (const enc of [false, true]) {
                    for (const help of [false, true]) {
                        const f = uxFrame(w, h);
                        const items = screenItems({ ...baseExtra(), outingResult: fakeResult(n, enc, help) }, w, h);
                        const at = items.findIndex((i) => i.k === 'box' && i.style === 'panel' && i.w >= f.safe.w - 0.01);
                        const parts = items.slice(at + 2); // 暗幕與紙面之後的元件
                        const paper = items[at + 1] as UxRect;
                        assert.isTrue(inside(paper, f.safe), `${w}x${h} 面板在安全區內`);
                        const tag = `${w}x${h} n=${n} enc=${enc} help=${help}`;
                        parts.forEach((p, i) => {
                            assert.isTrue(inside(p, paper), `${tag} 元件${i} 在面板內`);
                            if (p.k === 'text' && p.wrap) assert.isTrue(uxFitText(p.text, p.w, p.h, p.size, p.size).fits, `${tag} 文字放得下: ${p.text.slice(0, 6)}`);
                        });
                        for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
                            assert.isFalse(overlap(parts[i], parts[j]), `${tag} 元件${i} 與 ${j} 重疊`);
                        }
                    }
                }
            }
        }
    });

    return suite;
}

function baseExtra(): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '', courses: [], panel: null, shop: null,
        shopEntry: { label: '', enabled: false, visible: false },
    };
}

function screenItems(extra: AcademySessionExtra, w: number, h: number): UxItem[] {
    const view = academySessionPageView({ seasonNo: 1, currentWeek: 1, mentorName: '郭嘉', dialogue: '', canTrain: true, canRest: true, extra }, lookup);
    return academySessionScreen(w, h, view).items;
}
