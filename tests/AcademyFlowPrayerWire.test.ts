/**
 * AcademyFlowPrayerWire.test.ts — 學府主畫面接三個純邏輯模組（flowwire）
 *
 * 涵蓋：女神祈禱演出（第 18、36 回合推進時播放，沒有演出元件時用結果面板）、
 * 期中目標小卡（第 1～18 回合顯示目前分、預估分、狀態）、學識點帳本入口（點開看明細）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { ACADEMY_FLOW_FALLBACK_ZH_TW, sessionView, type AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import type { PrayerFxPlan } from '../assets/scripts/ui/core/AcademyGoddessPrayerFxAdapter';
import type { AcademyGoddessPrayerResult } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { isAcademyMidtermMissed } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_TOTAL_TURNS, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }
interface FxCall { plan: PrayerFxPlan; result: AcademyGoddessPrayerResult; finish: () => void }

const zhTw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n/zh-TW.json'), 'utf8')) as Record<string, string>;
const zhLookup = (key: string): string => zhTw[key] ?? key;

async function harness(opts: { withFx?: boolean; fxMode?: 'silent' | 'throw'; timeoutMs?: number } = {}): Promise<{
    ctrl: AcademyFlowController<FakeHost>; port: FakePort; session: FakeHost; clickers: Record<string, () => void>;
    fx: FxCall[]; graduated: number[];
}> {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll: FakeHost = { node: { active: true }, last: null };
    const session: FakeHost = { node: { active: true }, last: null };
    const clickers: Record<string, () => void> = {};
    const fx: FxCall[] = [];
    const graduated: number[] = [];
    const roster: AcademyChildLike[] = [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    let tokens = 1;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async (b) => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); return enroll; },
        mountSessionHost: async (b) => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); return session; },
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => zhLookup,
        toast: () => undefined,
        roster: () => roster,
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
        onGraduated: (s) => { graduated.push(s.currentTurn); },
        ...(opts.timeoutMs !== undefined ? { prayerFxTimeoutMs: opts.timeoutMs } : {}),
        ...(opts.withFx ? { playPrayerFx: (_host: FakeHost, plan: PrayerFxPlan, result: AcademyGoddessPrayerResult, onFinish: () => void) => {
            fx.push({ plan, result, finish: onFinish });
            if (opts.fxMode === 'throw') throw new Error('演出元件壞了');
        } } : {}),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    await ctrl.enroll();
    return { ctrl, port, session, clickers, fx, graduated };
}

type H = Awaited<ReturnType<typeof harness>>;

/** 推進一回合：先處理打斷與潁川事件，再訓練並確認；遇到祈禱面板先按確定 */
async function playTurn(h: H): Promise<void> {
    if (h.ctrl.mode === 'interrupt') await h.ctrl.resolveInterrupt();
    const g = h.port.record!.committed.gimmickStatePayload as { debatePending?: boolean; eventPending?: string | null; handCards?: unknown[] };
    if (g.eventPending) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' });
    if (g.debatePending) {
        const hand = (g.handCards ?? []).length;
        const picks = Array.from({ length: Math.min(3, hand) }, (_, k) => k);
        await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: hand === 0 ? 'SKIP' : `DEBATE:${picks.join(',')}` });
    }
    if (h.ctrl.mode === 'interrupt') await h.ctrl.resolveInterrupt();
    // 有待收新牌時修習會先被攔下問玩家（AcademyPendingCardGuard1226）；這裡代答放棄
    if ((h.port.record!.committed.gimmickStatePayload as { pendingCard?: unknown }).pendingCard) await h.ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DECLINE' });
    await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
    await h.ctrl.confirm();
}

/** 推進到祈禱結果筆數達到 n（最多 60 回合） */
async function playUntilPrayers(h: H, n: number): Promise<void> {
    for (let i = 0; i < 60; i++) {
        const done = (h.port.record!.committed.goddessPrayer?.results ?? []).length;
        if (done >= n) return;
        if (h.session.last?.actives.acPrayerBox) await h.ctrl.dismissPrayer();
        await playTurn(h);
    }
    throw new Error(`推進不到第 ${n} 次祈禱`);
}

function layoutIds(name: string): Set<string> {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/ui-spec/layouts/${name}.json`), 'utf8')) as { root: unknown };
    const ids = new Set<string>();
    const walk = (n: { id?: string; children?: unknown[] }): void => {
        if (n.id) ids.add(n.id);
        for (const c of n.children ?? []) walk(c as { id?: string; children?: unknown[] });
    };
    walk(json.root as { id?: string; children?: unknown[] });
    return ids;
}

function withSnapshot(h: H, patch: (s: AcademyStateSnapshot) => void): AcademyStateSnapshot {
    const snap = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
    patch(snap);
    return snap;
}

export function createAcademyFlowPrayerWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyFlowPrayerWire (學府主畫面接祈禱／期中小卡／學識點帳本)');

    // ── 期中進度條（flowwire 接 #3891） ──
    suite.test('期中進度條：第 1 回合顯示目前分、預估分與狀態；沒有趨勢時預估寫尚無趨勢', async () => {
        const h = await harness();
        const v = h.session.last!;
        assert.isTrue(v.actives.midtermBarRoot, '第 1 回合要顯示');
        assert.isTrue(v.texts.midtermBarNow.indexOf(String(ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast)) >= 0, v.texts.midtermBarNow);
        assert.isTrue(v.texts.midtermBarProjected.indexOf('尚無趨勢') >= 0, v.texts.midtermBarProjected);
        assert.equals(zhTw['ui.academy.midterm.status.noTrend'], v.texts.midtermBarStatus);
    });

    suite.test('期中進度條：預估達標＝可達標、差一點、危險三種狀態文字', async () => {
        const h = await harness();
        const goal = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const build = (perTurn: number): AcademyFlowViewState => {
            const snap = withSnapshot(h, (s) => {
                s.currentTurn = 6;
                s.stats = { str: 10, lea: 10, int: 10, pol: 10, cha: 10 };
                s.turnTotalHistory = [50 - 2 * perTurn, 50 - perTurn, 50];
            });
            return sessionView({ snapshot: snap, childName: '少主', mode: 'idle', settle: null, notice: '', pickedCards: [] }, zhLookup);
        };
        const remaining = ACADEMY_GROWTH_RULES.midtermGoal.turn - 6;
        const fast = Math.ceil((goal - 50) / remaining) + 1;
        const near = Math.floor((goal * 0.95 - 50) / remaining);
        assert.equals(zhTw['ui.academy.midterm.status.reachable'], build(fast).texts.midtermBarStatus);
        assert.equals(zhTw['ui.academy.midterm.status.nearMiss'], build(near).texts.midtermBarStatus);
        assert.equals(zhTw['ui.academy.midterm.status.danger'], build(1).texts.midtermBarStatus);
        assert.isTrue(build(fast).texts.midtermBarProjected.indexOf(String(Math.round(50 + fast * remaining))) >= 0, build(fast).texts.midtermBarProjected);
    });

    suite.test('期中進度條：目標回合之後再留兩回合顯示結果，之後才收起（回合讀 JSON，不寫死）', async () => {
        const h = await harness();
        const goalTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const at = (turn: number): boolean => sessionView({
            snapshot: withSnapshot(h, (s) => { s.currentTurn = turn; }), childName: '少主', mode: 'idle', settle: null, notice: '', pickedCards: [],
        }, zhLookup).actives.midtermBarRoot;
        assert.isTrue(at(1));
        assert.isTrue(at(goalTurn));
        assert.isTrue(at(goalTurn + 1));
        assert.isTrue(at(goalTurn + 2));
        assert.isFalse(at(goalTurn + 3));
    });

    // ── 學識點帳本 ──
    suite.test('學識點帳本：主畫面有入口鈕；點開才顯示面板，關閉收起', async () => {
        const h = await harness();
        assert.isTrue(h.session.last!.actives.btnAcLedger, '入口鈕');
        assert.isFalse(h.session.last!.actives.acLedgerBox, '預設收起');
        h.clickers.btnAcLedger();
        const open = h.session.last!;
        assert.isTrue(open.actives.acLedgerBox);
        assert.equals(zhTw['ui.academy.ledger.title'], open.texts.acLedgerTitle);
        assert.isTrue(/^目前學識點：\d+$/.test(open.texts.acLedgerBalance), open.texts.acLedgerBalance);
        assert.isTrue(open.texts.acLedgerIncome.indexOf(zhTw['ui.academy.ledger.source.course']) >= 0, open.texts.acLedgerIncome);
        assert.isTrue(open.texts.acLedgerSpend.indexOf(zhTw['ui.academy.ledger.use.tactic']) >= 0, open.texts.acLedgerSpend);
        assert.isTrue(open.actives.btnAcLedgerClose);
        h.clickers.btnAcLedgerClose();
        assert.isFalse(h.session.last!.actives.acLedgerBox);
    });

    suite.test('學識點帳本：餘額、近期明細與下一級學堂需求來自 knowledgeLedger', async () => {
        const h = await harness();
        const snap = withSnapshot(h, (s) => {
            s.knowledgeLedger = {
                balance: 7, earned: 10, spent: 3,
                entries: [
                    { kind: 'earn', category: 'course', amount: 10, balanceAfter: 10, turn: 2 },
                    { kind: 'spend', category: 'tactic', amount: 3, balanceAfter: 7, turn: 3 },
                ],
            } as AcademyStateSnapshot['knowledgeLedger'];
        });
        const v = sessionView({ snapshot: snap, childName: '少主', mode: 'idle', settle: null, notice: '', pickedCards: [], ledgerOpen: true }, zhLookup);
        assert.isTrue(v.texts.acLedgerBalance.indexOf('7') >= 0, v.texts.acLedgerBalance);
        assert.isTrue(v.texts.acLedgerRecent.indexOf(zhTw['ui.academy.ledger.use.tactic']) >= 0, v.texts.acLedgerRecent);
        assert.isTrue(v.texts.acLedgerNext.length > 0, '下一級學堂需求');
    });

    // ── 女神祈禱 ──
    suite.test('祈禱：第一學年末推進時播放演出一次，非結業年、結果與計畫一致；演出結束後面板出現', async () => {
        const h = await harness({ withFx: true });
        await playUntilPrayers(h, 1);
        assert.equals(1, h.fx.length);
        assert.equals(1, h.fx[0].plan.year);
        assert.isFalse(h.fx[0].plan.isFinalYear);
        assert.isFalse(h.fx[0].result.isFinalYear === true);
        assert.isFalse(h.session.last!.actives.acPrayerBox === true, '演出中先不顯示結果面板');
        h.fx[0].finish();
        assert.isTrue(h.session.last!.actives.acPrayerBox, '演出結束顯示結果');
        assert.equals(zhTw['ui.academy.prayer.title'], h.session.last!.texts.acPrayerTitle);
        assert.isTrue(h.session.last!.texts.acPrayerBody.length > 0);
        h.clickers.btnAcPrayerOk();
        assert.isFalse(h.session.last!.actives.acPrayerBox);
        await playTurn(h);
        assert.equals(1, h.fx.length, '同一學年不重播');
    });

    suite.test('祈禱：沒有演出元件時直接用結果面板顯示，按確定收起', async () => {
        const h = await harness();
        await playUntilPrayers(h, 1);
        assert.isTrue(h.session.last!.actives.acPrayerBox);
        assert.isTrue(h.session.last!.actives.btnAcPrayerOk);
        await h.ctrl.dismissPrayer();
        assert.isFalse(h.session.last!.actives.acPrayerBox);
    });

    suite.test('祈禱：結業年（第 36 回合）也演，帶最後衝刺資料；結業結算等祈禱確認後才開', async () => {
        const h = await harness({ withFx: true });
        await playUntilPrayers(h, 1);
        h.fx[0].finish();
        await h.ctrl.dismissPrayer();
        for (let i = 0; i < 60 && (h.port.record!.committed.goddessPrayer?.results ?? []).length < 2; i++) {
            if (h.session.last?.actives.acPrayerBox) await h.ctrl.dismissPrayer();
            await playTurn(h);
        }
        assert.equals(2, h.fx.length);
        assert.equals(2, h.fx[1].plan.year);
        assert.isTrue(h.fx[1].plan.isFinalYear);
        assert.isTrue(h.fx[1].plan.sprint !== null);
        assert.isTrue(h.fx[1].result.isFinalYear === true);
        assert.equals(ACADEMY_TOTAL_TURNS, h.port.record!.committed.currentTurn);
        assert.equals('interrupt', h.ctrl.mode, '第 36 回合結業確認打斷');
        await h.ctrl.resolveInterrupt();
        assert.equals('graduated', h.ctrl.mode);
        assert.equals(0, h.graduated.length, '祈禱確認前不開結業結算');
        h.fx[1].finish();
        assert.equals(0, h.graduated.length);
        await h.ctrl.dismissPrayer();
        assert.equals(1, h.graduated.length, '確認祈禱後才進結業結算');
    });

    // ── 祈禱卡死保底（#3859 審查 H1／M1／M2） ──
    const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

    suite.test('祈禱保底：演出元件一直不呼叫 onFinish，逾時後強制顯示面板與確定鈕', async () => {
        const h = await harness({ withFx: true, timeoutMs: 30 });
        await playUntilPrayers(h, 1);
        assert.isFalse(h.session.last!.actives.acPrayerBox === true, '逾時前先不顯示');
        await sleep(80);
        assert.isTrue(h.session.last!.actives.acPrayerBox, '逾時強制顯示結果面板');
        assert.isTrue(h.session.last!.actives.btnAcPrayerOk, '確定鈕要能按');
        h.clickers.btnAcPrayerOk();
        assert.isFalse(h.session.last!.actives.acPrayerBox);
    });

    suite.test('祈禱保底：演出元件丟例外時立刻顯示面板', async () => {
        const h = await harness({ withFx: true, fxMode: 'throw', timeoutMs: 60000 });
        await playUntilPrayers(h, 1);
        assert.isTrue(h.session.last!.actives.acPrayerBox, '例外後直接走保底');
        assert.isTrue(h.session.last!.actives.btnAcPrayerOk);
    });

    suite.test('祈禱保底：onFinish 重複呼叫、逾時再補一次，確定後面板不會復活，結業結算只開一次', async () => {
        const h = await harness({ withFx: true, timeoutMs: 30 });
        await playUntilPrayers(h, 1);
        h.fx[0].finish(); h.fx[0].finish();
        await h.ctrl.dismissPrayer();
        h.fx[0].finish();
        await sleep(80);
        assert.isFalse(h.session.last!.actives.acPrayerBox === true, '確定後逾時與重複 onFinish 都不能讓面板復活');
        for (let i = 0; i < 60 && (h.port.record!.committed.goddessPrayer?.results ?? []).length < 2; i++) {
            if (h.session.last?.actives.acPrayerBox) await h.ctrl.dismissPrayer();
            await playTurn(h);
        }
        await h.ctrl.resolveInterrupt();
        h.fx[1].finish(); h.fx[1].finish();
        await h.ctrl.dismissPrayer();
        await h.ctrl.dismissPrayer();
        await sleep(80);
        assert.equals(1, h.graduated.length, '結業結算只開一次');
    });

    suite.test('祈禱殘留：關畫面後祈禱面板與被擋的結業結算都清掉，重開修業不會再冒出舊面板', async () => {
        const h = await harness({ withFx: true });
        await playUntilPrayers(h, 1);
        h.fx[0].finish();
        assert.isTrue(h.session.last!.actives.acPrayerBox);
        h.ctrl.closeAll();
        await h.ctrl.openSession();
        assert.isFalse(h.session.last!.actives.acPrayerBox === true, '重開後不再顯示舊祈禱面板');
        await h.ctrl.dismissPrayer();
        assert.equals(0, h.graduated.length, '清掉後確定鈕不會誤開結業');
    });

    suite.test('祈禱評級：期中未達標的扣分要算進祈禱計畫，與結業評級一致', async () => {
        const h = await harness({ withFx: true });
        await playUntilPrayers(h, 1);
        const snap = h.port.record!.committed;
        const expected = isAcademyMidtermMissed(snap) ? ACADEMY_GROWTH_RULES.rating.midtermMissDeduction : 0;
        assert.equals(expected, h.fx[0].plan.midtermPenalty);
        assert.isTrue(expected > 0, '這條測試路線（只練智力）期中必未達標，扣分要大於 0');
    });

    // ── 版面與語系 ──
    suite.test('版面 id：三件新節點與按鈕都在 academy-session-main，view 的每個 key 都合法', async () => {
        const ids = layoutIds('academy-session-main');
        for (const id of ['midtermBarRoot', 'midtermBarNow', 'midtermBarProjected', 'midtermBarStatus', 'btnAcLedger', 'acLedgerLabel',
            'acLedgerBox', 'acLedgerTitle', 'acLedgerBalance', 'acLedgerIncome', 'acLedgerSpend', 'acLedgerRecent', 'acLedgerNext',
            'btnAcLedgerClose', 'acLedgerCloseLabel', 'acPrayerBox', 'acPrayerTitle', 'acPrayerBody', 'btnAcPrayerOk', 'acPrayerOkLabel']) {
            assert.isTrue(ids.has(id), `缺 ${id}`);
        }
        const h = await harness({ withFx: true });
        h.clickers.btnAcLedger();
        await playUntilPrayers(h, 1);
        h.fx[0].finish();
        const v = h.session.last!;
        const missing: string[] = [];
        for (const group of [v.texts, v.actives, v.enabled, v.fills ?? {}]) for (const key of Object.keys(group)) if (!ids.has(key)) missing.push(key);
        for (const id of Object.keys(h.clickers)) if (!ids.has(id) && !layoutIds('academy-enroll-main').has(id)) missing.push(`button:${id}`);
        assert.equals('', missing.join(','));
    });

    suite.test('語系：新增的 flow 鍵都在 fallback 與四語系，且主畫面用到的既有鍵四語系都有', () => {
        const newKeys = Object.keys(ACADEMY_FLOW_FALLBACK_ZH_TW).filter((k) => /sess\.(midterm|ledger|prayer)/.test(k));
        assert.isTrue(newKeys.length >= 8, `新鍵數 ${newKeys.length}`);
        const reused = ['ui.academy.midterm.status.reachable', 'ui.academy.midterm.status.nearMiss', 'ui.academy.midterm.status.danger', 'ui.academy.ledger.title', 'ui.academy.prayer.title'];
        const problems: string[] = [];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of [...newKeys, ...reused]) if (typeof bundle[k] !== 'string' || bundle[k] === '') problems.push(`${lang}缺${k}`);
        }
        assert.equals('', problems.join(','));
    });

    return suite;
}
