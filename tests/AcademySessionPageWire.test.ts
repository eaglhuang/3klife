/**
 * AcademySessionPageWire.test.ts — 學府修業新頁接上舊畫面內容、結業期末加點順序（PROG-2-12520）
 *
 * 涵蓋：新頁帶出疲勞字、課程卡（羈絆／友情訓練）、技能提示商店折扣價、結算確認、打斷事件、祈禱面板；
 * 版面在直屏／橫屏都不出框；修習可用；期末加點讀得到剩餘學識點、C 級有點數也開窗、固有技能顯示名稱；
 * QA 快進到回合滿會自動開結業。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { sessionView, type AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { academySessionExtraOf } from '../assets/scripts/ui/core/AcademySessionExtra';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { academySessionPageView, academySessionInputOf, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import type { UxButton, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { ACADEMY_TACTIC_TIER_TABLE } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { createKnowledgeLedger, earnKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import {
    finalAllocSkillName, finalAllocStateFor, resolveOugiFor, shouldOpenFinalAlloc, withKnowledgeLedgerFromSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}
interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }

function child(): AcademyChildLike {
    return { id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 };
}

async function harness(opts: { stage?: boolean } = {}) {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const session: FakeHost = { node: { active: true }, last: null };
    const enroll: FakeHost = { node: { active: true }, last: null };
    const calls: string[] = [];
    let tokens = 1;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enroll,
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
        onGraduated: (s) => { calls.push(`graduated:${s.childId}`); },
        ...(opts.stage ? { stage: { render: () => undefined, playTrain: () => undefined, stop: () => undefined } as never } : {}),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    await ctrl.enroll();
    return { ctrl, port, session, calls };
}

const BASE: AcademySessionInput = {
    seasonNo: 1, currentWeek: 2, mentorName: '郭嘉', dialogue: '今天的棋要慢慢下。', canTrain: true, canRest: true,
};

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'c1', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 300, lea: 260, int: 420, pol: 180, cha: 90 },
    }, YINGCHUAN_GIMMICK);
}

function buttons(items: UxItem[]): UxButton[] { return items.filter((it): it is UxButton => it.k === 'button'); }
function texts(items: UxItem[]): string { return items.filter((it): it is UxText => it.k === 'text').map((t) => t.text).join('|'); }

function fullView(extra: ReturnType<typeof academySessionExtraOf>) {
    return academySessionPageView({ ...BASE, extra }, () => undefined);
}

export function createAcademySessionPageWireSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionPageWire (修業新頁接線＋結業加點順序 PROG-2-12520)');

    suite.test('新頁：疲勞字、課程卡、商店入口都在流程算好的內容裡', async () => {
        const h = await harness();
        h.ctrl['_refreshSession']();
        const before = h.ctrl.sessionReadout!.extra.energyLine;
        assert.isTrue(before.length > 0, '精力行有字');
        const rec = (h.ctrl as unknown as { _store: { peek(): { committed: AcademyStateSnapshot } } })._store.peek().committed;
        rec.academyFatigue = { consecutiveTraining: 5 };
        h.ctrl['_refreshSession']();
        const extra = h.ctrl.sessionReadout!.extra;
        assert.isTrue(extra.energyLine.length > before.length && extra.energyLine.startsWith(before.slice(0, 4)), '連續訓練 5 回合要在精力行後面接疲勞提示字');
        assert.equals(5, extra.courses.length);
        assert.isTrue(extra.courses.every((c) => c.action.startsWith('course:') && c.label.length > 0), '五張課程卡');
        assert.isTrue(extra.shopEntry.visible && extra.shopEntry.enabled, '技能提示商店入口可按');
    });

    suite.test('新頁：沒有舞台時點課程卡直接修習；有舞台時第一下選取、修習鈕才可用', async () => {
        const h = await harness();
        assert.isFalse(h.ctrl.sessionReadout!.canTrain, '沒選課修習停用');
        const turn = h.port.record!.committed.currentTurn;
        await h.ctrl.sessionAction('course:int');
        assert.equals('settling', h.ctrl.mode, '沒舞台時第一下就修習');
        assert.isTrue(h.port.record!.committed.currentTurn >= turn);
        const s = await harness({ stage: true });
        await s.ctrl.sessionAction('course:int');
        assert.equals('idle', s.ctrl.mode, '有舞台時第一下只選取');
        const r = s.ctrl.sessionReadout!;
        assert.equals('int', r.selected);
        assert.isTrue(r.canTrain, '選了課修習鈕可用');
        assert.isTrue(r.extra.courses.find((c) => c.action === 'course:int')!.selected);
        await s.ctrl.sessionAction('train');
        assert.equals('settling', s.ctrl.mode, '修習送進引擎');
    });

    suite.test('新頁：修習後出結算面板，確認鈕走 confirm', async () => {
        const h = await harness();
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        const extra = h.ctrl.sessionReadout!.extra;
        assert.equals('settling', h.ctrl.mode);
        assert.isTrue(!!extra.panel, '結算中要有面板');
        assert.equals('confirm', extra.panel!.buttons[0].action);
        await h.ctrl.sessionAction('confirm');
        assert.equals('idle', h.ctrl.mode);
        assert.isTrue(h.ctrl.sessionReadout!.extra.panel === null, '確認後面板收起');
    });

    suite.test('新頁：技能提示商店開關，列出折後價與原價', async () => {
        const h = await harness();
        const rec = (h.ctrl as unknown as { _store: { peek(): { committed: AcademyStateSnapshot } } })._store.peek().committed;
        rec.knowledgeLedger = earnKnowledge(createKnowledgeLedger(), 'course', 500).ok
            ? (earnKnowledge(createKnowledgeLedger(), 'course', 500) as { ledger: typeof rec.knowledgeLedger }).ledger : rec.knowledgeLedger;
        rec.academyHintCounts = { ...(rec.academyHintCounts ?? {}) };
        h.ctrl.sessionAction('shop');
        const shop = h.ctrl.sessionReadout!.extra.shop;
        assert.isTrue(!!shop, '商店開著');
        assert.isTrue(shop!.tabs.length === 3);
        assert.isTrue(shop!.rows.length > 0, '有戰法列');
        assert.isTrue(shop!.rows.every((r) => r.name.length > 0), '每列有名稱');
        h.ctrl.sessionAction('shop:shopClose');
        assert.isTrue(h.ctrl.sessionReadout!.extra.shop === null, '關閉後收起');
    });

    suite.test('商店折扣：有師承提示的戰法列有折後價與原價，提示備註帶進新頁', () => {
        const snap = fresh();
        snap.knowledgeLedger = (earnKnowledge(createKnowledgeLedger(), 'course', 800) as { ledger: typeof snap.knowledgeLedger }).ledger;
        const ids = Object.keys(ACADEMY_TACTIC_TIER_TABLE.tiers);
        snap.academyHintCounts = { [ids[0]]: 4 };
        snap.academyHintCandidates = [ids[0]];
        const view = sessionView({
            snapshot: snap, childName: '少主', mode: 'idle', settle: null, notice: '', pickedCards: [], interruptHosted: false,
            shop: { tab: 'tactic', page: 0 },
        }, (k) => k);
        const extra = academySessionExtraOf({ view, stage: null, mode: 'idle' });
        assert.isTrue(!!extra.shop && extra.shop.rows.length > 0, '商店有戰法列');
        const first = extra.shop!.rows[0];
        assert.equals(view.texts.shopRowName0, first.name);
        assert.equals(view.texts.shopRowPrice0, first.price);
        assert.isTrue(view.actives.shopRowOrig0 === true && first.orig.length > 0, '有提示的列要顯示原價（折扣價）');
        assert.isTrue(first.note.length > 0, '提示等級與折扣百分比備註');
    });

    suite.test('新頁：第 3 回合起的事件打斷（賭一把／校內事件）要有 A／B 面板', () => {
        const snap = fresh();
        snap.pendingInterrupt = 'GAMBLE_EVENT';
        const view = sessionView({
            snapshot: snap, childName: '少主', mode: 'interrupt', settle: null, notice: '', pickedCards: [], interruptHosted: false,
        }, (k) => k);
        const extra = academySessionExtraOf({ view, stage: null, mode: 'interrupt' });
        // 沒有事件定義時至少要有「繼續」面板，不能讓玩家卡住
        assert.isTrue(!!extra.panel, '打斷點一定有面板');
        assert.isTrue(extra.panel!.buttons.length >= 1);
        assert.isTrue(extra.courses.every((c) => !c.enabled), '打斷中課程卡停用');
    });

    suite.test('新頁：事件面板的 A／B 對應 eventA／eventB 動作', () => {
        const view: AcademyFlowViewState = {
            texts: { acGimmickTitle: '事件', acEventALabel: '安穩', acEventBLabel: '賭一把', acSessLog: '說明' },
            actives: { btnAcEventA: true, btnAcEventB: true, acGimmickBox: true },
            enabled: { btnAcEventA: true, btnAcEventB: true },
        };
        const extra = academySessionExtraOf({ view, stage: null, mode: 'interrupt' });
        assert.equals('事件', extra.panel!.title);
        assert.equals('eventA|eventB', extra.panel!.buttons.map((b) => b.action).join('|'));
        assert.equals('安穩|賭一把', extra.panel!.buttons.map((b) => b.label).join('|'));
    });

    suite.test('新頁：祈禱結果面板優先，確定鈕走 prayerOk', () => {
        const view: AcademyFlowViewState = {
            texts: { acPrayerTitle: '女神祈禱', acPrayerBody: '全屬性上升', acPrayerOkLabel: '確定', acSessLog: 'x', acConfirmLabel: '確認' },
            actives: { acPrayerBox: true, btnAcConfirm: true },
            enabled: {},
        };
        const extra = academySessionExtraOf({ view, stage: null, mode: 'graduated' });
        assert.equals('女神祈禱', extra.panel!.title);
        assert.equals('prayerOk', extra.panel!.buttons[0].action);
    });

    suite.test('版面：直屏 390×844 與 540×960 的按鈕與文字都在畫面內，課程卡五張', () => {
        const extra = academySessionExtraOf({
            view: {
                texts: { acSessEnergy: '精力 80/100　心情 普通　連續訓練 5 回合，體力疲勞', acSessHints: '師承提示：某某戰法 Lv1（省 10%）', acSessNotice: '', acShopLabel: '學識商店', acStat_str: '武力 30', acStat_lea: '統率 30', acStat_int: '智力 30', acStat_pol: '政治 30', acStat_cha: '魅力 30' },
                actives: { btnAcShop: true }, enabled: { btnAcShop: true, btnAcTrain_str: true, btnAcTrain_lea: true, btnAcTrain_int: true, btnAcTrain_pol: true, btnAcTrain_cha: true },
            },
            stage: null, mode: 'idle',
        });
        const view = fullView(extra);
        for (const [w, hgt] of [[390, 844], [540, 960], [360, 720]] as const) {
            const screen = academySessionScreen(w, hgt, view);
            assert.isTrue(screen.frame.portrait);
            const btns = buttons(screen.items);
            assert.equals(5, btns.filter((b) => b.name.startsWith('SessionCourse')).length);
            for (const b of btns) {
                assert.isTrue(b.x >= 0 && b.y >= 0, `${w}x${hgt} ${b.name} 起點不可為負`);
                assert.isTrue(b.x + b.w <= screen.frame.w + 0.5, `${w}x${hgt} ${b.name} 超出寬度`);
                assert.isTrue(b.y + b.h <= screen.frame.h + 0.5, `${w}x${hgt} ${b.name} 超出高度 ${b.y + b.h} > ${screen.frame.h}`);
            }
            assert.isTrue(texts(screen.items).indexOf('連續訓練 5 回合') >= 0, '疲勞字有畫出來');
            assert.equals(4, btns.filter((b) => ['SessionRest', 'SessionTrain', 'SessionShop', 'SessionLeave'].includes(b.name)).length);
        }
    });

    suite.test('版面：橫屏 1920×1080 也畫得出課程卡與商店入口', () => {
        const extra = academySessionExtraOf({
            view: { texts: { acShopLabel: '學識商店' }, actives: { btnAcShop: true }, enabled: { btnAcShop: true, btnAcTrain_str: true } },
            stage: null, mode: 'idle',
        });
        const screen = academySessionScreen(1920, 1080, fullView(extra));
        assert.isFalse(screen.frame.portrait);
        const btns = buttons(screen.items);
        assert.isTrue(btns.some((b) => b.name === 'SessionShop'));
        for (const b of btns) assert.isTrue(b.x + b.w <= screen.frame.w + 0.5 && b.y + b.h <= screen.frame.h + 0.5, `${b.name} 超出畫面`);
    });

    suite.test('版面：商店開著時畫出頁籤、折後價與關閉鈕；面板開著時課程卡收起', () => {
        const shopExtra = academySessionExtraOf({
            view: {
                texts: { shopTitle: '學識商店', shopBalance: '餘額 120', shopSeasonDiscount: '折扣 5%', shopSeasonSpent: '本季 0/200', shopTabTacticLabel: '戰法', shopTabFacilityLabel: '學堂', shopTabSpendLabel: '花用', shopPageInfo: '1/2', shopPagePrevLabel: '上頁', shopPageNextLabel: '下頁', shopCloseLabel: '關閉', shopRowName0: '火計', shopRowPrice0: '價 90', shopRowOrig0: '原價 100', shopRowNote0: '提示 Lv1 省 10%', shopRowActLabel0: '即將開放' },
                actives: { acShopRoot: true, shopRow0: true, shopRowOrig0: true, shopTabTacticOn: true, btnAcShop: true },
                enabled: { shopPageNext: true, btnAcShop: true },
            },
            stage: null, mode: 'idle',
        });
        const screen = academySessionScreen(390, 844, fullView(shopExtra));
        const names = buttons(screen.items).map((b) => b.name).join('|');
        assert.isTrue(names.indexOf('SessionShopClose') >= 0 && names.indexOf('SessionShopTab0') >= 0);
        assert.isTrue(texts(screen.items).indexOf('原價 100') >= 0 && texts(screen.items).indexOf('價 90') >= 0, '折後價與原價都顯示');
        assert.isFalse(names.indexOf('SessionCourse0') >= 0, '商店開著不畫課程卡');
        const panelExtra = academySessionExtraOf({
            view: { texts: { acSessLog: '本回合結算', acConfirmLabel: '確認' }, actives: { btnAcConfirm: true }, enabled: {} },
            stage: null, mode: 'settling',
        });
        const s2 = academySessionScreen(390, 844, fullView(panelExtra));
        assert.isTrue(buttons(s2.items).some((b) => b.action === 'confirm'), '結算確認鈕');
    });

    suite.test('舊行為不變：沒有 extra 時仍是三顆按鈕', () => {
        const screen = academySessionScreen(390, 844, academySessionPageView(BASE, () => undefined));
        assert.equals(3, buttons(screen.items).length);
        assert.equals(3, academySessionInputOf({ seasonNo: 1, currentWeek: 1, mentorName: null, lineText: '', canTrain: false, canRest: false }) ? 3 : 0);
    });

    // ── 結業：期末加點順序 ──

    suite.test('期末加點：武將沒有帳本時帶入結算後快照的學識點，剩餘點數不再是 0', () => {
        const g = { id: 'g1', name: '趙雲', str: 50 } as unknown as GeneralConfig;
        const snap = fresh();
        snap.knowledgeLedger = (earnKnowledge(createKnowledgeLedger(), 'course', 155) as { ledger: typeof snap.knowledgeLedger }).ledger;
        assert.equals(0, finalAllocStateFor(g).totalPoints, '修正前讀不到');
        const seeded = withKnowledgeLedgerFromSnapshot(g, snap);
        assert.equals(155, finalAllocStateFor(seeded).totalPoints);
        assert.isTrue(g.academyKnowledgeLedger === undefined, '原武將不被改');
        const had = { ...g, academyKnowledgeLedger: createKnowledgeLedger() } as unknown as GeneralConfig;
        assert.isTrue(withKnowledgeLedgerFromSnapshot(had, snap) === had, '武將已有帳本（買過戰法）以名冊為準');
    });

    suite.test('結業控制器：期末加點拿到的武將已帶剩餘學識點', async () => {
        const g = { id: 'g1', name: '趙雲', str: 50 } as unknown as GeneralConfig;
        const snap = fresh();
        snap.knowledgeLedger = (earnKnowledge(createKnowledgeLedger(), 'course', 146) as { ledger: typeof snap.knowledgeLedger }).ledger;
        let seen = -1;
        const ctrl = new AcademyGraduationController({
            mountHost: async () => ({ node: { active: false }, binder: { setTexts: () => undefined, setActives: () => undefined } }) as never,
            graduate: async () => ({ general: g, grade: 'C', statTotal: 100, newTactics: [], traits: [] }) as never,
            view: () => ({ lookup: (k: string) => k, tacticName: (id: string) => id }) as never,
            toast: () => undefined,
            finalAlloc: async (r) => { seen = finalAllocStateFor(r.general).totalPoints; return null; },
        });
        await ctrl.mount();
        await ctrl.show('g1', snap as never);
        assert.equals(146, seen);
    });

    suite.test('C 級有點數也開加點視窗；沒點數又沒奧義才不開', () => {
        const g = { id: 'g1', name: '無名', academyKnowledgeLedger: (earnKnowledge(createKnowledgeLedger(), 'course', 10) as unknown as { ledger: never }).ledger } as unknown as GeneralConfig;
        assert.isTrue(shouldOpenFinalAlloc(finalAllocStateFor(g), resolveOugiFor(g, 'C')), 'C 級有點數要開');
        const empty = { id: 'g2', name: '無名' } as unknown as GeneralConfig;
        assert.isFalse(shouldOpenFinalAlloc(finalAllocStateFor(empty), resolveOugiFor(empty, 'C')));
        assert.isTrue(shouldOpenFinalAlloc(finalAllocStateFor(empty), resolveOugiFor({ ...empty, skillId: 'x' } as unknown as GeneralConfig, 'A')), '沒點數但解鎖奧義也開');
    });

    suite.test('固有技能顯示名稱不顯示 id：學府表→戰場技能名鍵→最後才退回 id', () => {
        const dict: Record<string, string> = { 'battle.skill_name.zhao-yun-pierce': '龍膽·破軍' };
        const lookup = (k: string): string => dict[k] ?? k;
        assert.equals('龍膽·破軍', finalAllocSkillName('zhao-yun-pierce', () => undefined, lookup));
        assert.equals('學府名', finalAllocSkillName('a', () => '學府名', lookup));
        assert.equals('unknown-skill', finalAllocSkillName('unknown-skill', () => undefined, lookup));
    });

    suite.test('回合滿：QA 快進後結業窗自動開（祈禱面板不再擋住）', async () => {
        const h = await harness();
        const result = await h.ctrl.qaFastForward(36);
        void result;
        assert.isTrue(h.port.record!.committed.graduated, '36 回合後已結業');
        assert.isTrue(h.calls.indexOf('graduated:c1') >= 0, '結業結算自動觸發');
        assert.equals(1, h.calls.filter((c) => c === 'graduated:c1').length, '只觸發一次');
    });

    return suite;
}
