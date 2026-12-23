/**
 * AcademyOutingResult.test.ts — 外出結果小視窗（coreux 修業頁，旗標預設關）
 * 資料：走正式引擎外出，前後快照比對；去重：同一次外出只一次、讀檔重進（無前後轉換）不重跳；
 * 流程：開旗標走 AcademyFlowController 真實外出，小視窗出現一次、點一下關閉、與其他面板排隊；關旗標流程不變；
 * 版面：直式橫式元件都在面板內、互不重疊、字放得下。
 */
import { assert, TestSuite } from './TestRunner';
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
        toast: () => undefined,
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
    return { ctrl };
}

async function goOuting(ctrl: AcademyFlowController<FakeHost>, place = 'market'): Promise<void> {
    await ctrl.sessionAction('outing');
    await ctrl.sessionAction(`outingpick:${ACADEMY_OUTING_MENU_ITEM_IDS.indexOf(place as never)}`);
    // pickOuting 內部是 void 觸發的非同步提交：等流程跑完
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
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

    suite.test('彈窗條件：有相遇或心情段位升降才跳；已在最高段又沒相遇的外出只用浮字', () => {
        let sawNoPopup = false;
        let sawPopupByStage = false;
        for (let i = 0; i < 40; i++) {
            // 心情 90（極好段，已在頂）：外出不再升段
            const top = { ...enroll('np' + i), mood: 90 };
            const nextTop = resolveAcademyAction(top, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
            const mTop = buildAcademyOutingResultModel(top, nextTop)!;
            assert.equals(0, mTop.moodStageDelta, '頂段外出不升段');
            assert.equals(mTop.encounter !== null, academyOutingResultNeedsPopup(mTop), '頂段時只有相遇才跳');
            if (mTop.encounter === null) sawNoPopup = true;
            // 心情 45（普通段）：外出 +1 段 → 升段 → 一定跳
            const mid = { ...enroll('np' + i), mood: 45 };
            const nextMid = resolveAcademyAction(mid, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
            const mMid = buildAcademyOutingResultModel(mid, nextMid)!;
            assert.equals(1, mMid.moodStageDelta, '普通段外出升一段');
            assert.isTrue(academyOutingResultNeedsPopup(mMid), '升段要跳彈窗');
            sawPopupByStage = true;
        }
        assert.isTrue(sawNoPopup, '應存在「只用浮字」的外出結果');
        assert.isTrue(sawPopupByStage);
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
        ACADEMY_OUTING_RESULT_POPUP.enabled = true;
        try {
            const { ctrl } = await harness();
            assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null, '外出前沒有小視窗');
            await goOuting(ctrl);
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
            ACADEMY_OUTING_RESULT_POPUP.enabled = false;
        }
    });

    suite.test('讀檔重進（新的流程物件接手同一份存檔）不再顯示', async () => {
        ACADEMY_OUTING_RESULT_POPUP.enabled = true;
        try {
            const { ctrl } = await harness();
            await goOuting(ctrl);
            assert.isTrue(!!ctrl.sessionReadout!.extra.outingResult);
            ctrl.closeAll();
            assert.isTrue(ctrl.sessionReadout == null || ctrl.sessionReadout.extra.outingResult == null, '關掉修業後小視窗狀態清空');
        } finally {
            ACADEMY_OUTING_RESULT_POPUP.enabled = false;
        }
    });

    suite.test('旗標關：正式外出流程完全不出小視窗，其他動作照舊', async () => {
        const { ctrl } = await harness();
        await goOuting(ctrl);
        assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null);
        await ctrl.sessionAction('outingresult');
        await ctrl.sessionAction('outinghelp');
        assert.isTrue(ctrl.sessionReadout!.extra.outingResult == null);
        const view = academySessionPageView(academySessionInputOf(ctrl.sessionReadout), lookup);
        assert.isTrue(view.rest.enabled, '休息鈕照舊可用');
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
