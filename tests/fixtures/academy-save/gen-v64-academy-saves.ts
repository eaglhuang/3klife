/**
 * gen-v64-academy-saves：從 v64 程式（提交 ae06a01459，與 ae06a0145 同一版）跑真的學府流程，
 * 產出四份 v64 學府存檔到 tests/fixtures/academy-save/（不手填任何存檔欄位）。
 *
 * 用法（在 v64 匯出目錄執行，該目錄已 npm ci，不在工作樹跑）：
 *   timeout 600 npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/fixtures/academy-save/gen-v64-academy-saves.ts <輸出目錄絕對路徑>
 *
 * 種子：入學種子 = "3klife-world|clan-rival-01"（issueSeed 以 clanUuid 組成）。
 * 宿敵：固定用 clan-rival-01（總PM 裁定③）；走到中段（第 18 回合）時必須已有宿敵紀錄（rivalRecords 非空），否則失敗。
 *       宿敵紀錄來自真的外出流程（pickOuting 抽到勁敵學府事件），不是手填。
 * 行動策略（每個種子相同）：每季第 2 回合（turn%9===1）外出一次（每季只能外出一次；春季去市集、夏季去山丘，
 *       兩處各有一則勁敵事件），其餘回合修習（五維輪流）；體力低於 LOW_ENERGY 先休息。
 *
 * 四份存檔（欄位就是 port 落盤的 PersistedAcademyRecord，檔名 academy-save-v64-<名>.json）：
 *   enrolled         入學當下（剛 enroll、尚未行動）
 *   midterm-t18      學期中段：第 18 回合開始時（期中考評打斷點已處理）
 *   pre-finals-t35   期末前：第 35 回合開始時，之後還有第 35、36 兩回合
 *   graduated        結業後：第 36 回合行動後結束，GRADUATION 打斷點已確認，committed.graduated 為真
 *
 * 只寫檔、不改任何產品程式；工作樹內不跑本腳本，產出後把四份 JSON 與本腳本一起 commit。
 */
import * as fs from 'fs';
import * as path from 'path';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../../../assets/scripts/ui/core/AcademyFlowController';
import type { AcademyFlowViewState } from '../../../assets/scripts/ui/core/AcademyFlowView';
import { ACADEMY_OUTING_MENU_ITEM_IDS } from '../../../assets/scripts/ui/core/AcademyOutingMenuView';
import { standaloneAcademyRig } from '../../AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../../../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../../../assets/scripts/core/systems/GameClock';
import { supportCardAsMentorCard } from '../../../assets/scripts/core/systems/SupportCardMentorBridge';
import type { SupportCardV1 } from '../../../assets/scripts/shared/support/SupportCardConfig';

const OUT_DIR = process.argv[2];
if (!OUT_DIR || !path.isAbsolute(OUT_DIR)) throw new Error('請傳入輸出目錄的絕對路徑');

const MIDTERM_TURN = 18;
const PRE_FINALS_TURN = 35;
const GRADUATION_TURN = 36;
/** 體力低於此值就先休息（策略：避免體力歸零後修習與外出都被擋） */
const LOW_ENERGY = 40;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'] as const;
/** 每季回合數（academy-growth-rules.json seasonEvent.turnsPerSeason） */
const TURNS_PER_SEASON = 9;
/** 各季外出地點輪流：春市集、夏山丘（與勁敵事件 spring_11／summer_11 同地點） */
const OUTING_PLACE_BY_SEASON = ['market', 'hill'] as const;
/** 宿敵種子（總PM 裁定③）：固定 clan-rival-01 */
const RIVAL_SEED = 'clan-rival-01';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

interface Host { node: { active: boolean }; last: AcademyFlowViewState | null }
const newHost = (): Host => ({ node: { active: false }, last: null });

/** 與 tests/AcademyFlowBugRig.ts 的 academyFlowBugRig() 相同接線，只把 clanUuid 換成參數（入學種子隨之改變） */
async function genRig(clanUuid: string) {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port, clanUuid);
    const enroll = newHost();
    const session = newHost();
    const toasts: string[] = [];
    const page: { texts: Record<string, string>; actives: Record<string, boolean>; press: ((action: string) => void) | null } = { texts: {}, actives: {}, press: null };
    const roster: AcademyChildLike[] = [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'assets/resources/data/academy-support-cards.json'), 'utf8')) as { cards: SupportCardV1[] };
    const card = supportCardAsMentorCard(raw.cards.find((c) => c.cardId === 'SUP_SIMA_HUI')!, 0);
    let tokens = 3;
    // 本腳本對應 v64 介面（含 mountSessionHost）；工作樹 AcademyFlowDeps 已改版，故只在 v64 目錄執行，這裡以 cast 過型別檢查
    const deps: Partial<AcademyFlowDeps<Host>> & Record<string, unknown> = {
        mountEnrollHost: async () => enroll,
        mountSessionHost: async () => session,
        tacticName: (id) => `名:${id}`,
        replacePage: { render: (view, press) => { page.texts = view.texts; page.actives = view.actives; page.press = press; }, hide: () => { page.press = null; } },
        studentPersonality: () => 'Loyal',
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [card],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => clanUuid,
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
    };
    const ctrl = new AcademyFlowController<Host>(deps as AcademyFlowDeps<Host>);
    await ctrl.mount();
    await ctrl.openEnroll();
    return { ctrl, port, toasts, rig, page, session };
}
type GenRig = Awaited<ReturnType<typeof genRig>>;

const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** 與 tests/AcademyFlowBugRig.ts 的 clearAcademyBlocks() 相同：照玩家會按的鈕處理結算、打斷點、事件、清談 */
async function clearBlocks(h: GenRig): Promise<void> {
    for (let i = 0; i < 12; i++) {
        if (h.ctrl.mode === 'settling') { await h.ctrl.confirm(); continue; }
        if (h.ctrl.mode === 'interrupt') { await h.ctrl.resolveInterrupt(); continue; }
        const g = h.port.record!.committed.gimmickStatePayload as { eventPending?: string | null; debatePending?: boolean; handCards: unknown[] };
        if (g.eventPending) { await h.ctrl.pickEventOption('A'); continue; }
        if (g.debatePending) {
            if (g.handCards.length === 0) { await h.ctrl.sessionAction('skip'); continue; }
            for (let c = 0; c < Math.min(3, g.handCards.length); c++) await h.ctrl.pickCard(c);
            await h.ctrl.playDebate();
            continue;
        }
        return;
    }
}

/** 走一回合；行動沒用掉回合就改休息 */
async function oneTurn(h: GenRig, turn: number): Promise<void> {
    const before = h.port.record!.committed.currentTurn;
    if (h.port.record!.committed.energy < LOW_ENERGY) {
        await h.ctrl.act({ actionType: 'REST' });
        await clearBlocks(h);
        return;
    }
    if (turn % TURNS_PER_SEASON === 1) {
        h.ctrl.openOuting();
        const season = Math.floor(turn / TURNS_PER_SEASON);
        await h.ctrl.pickOuting(ACADEMY_OUTING_MENU_ITEM_IDS.indexOf(OUTING_PLACE_BY_SEASON[season % OUTING_PLACE_BY_SEASON.length]));
        for (let w = 0; w < 40 && h.port.record!.committed.currentTurn === before; w++) await tick(25);
        h.ctrl.closeOuting();
    }
    if (h.port.record!.committed.currentTurn === before) {
        const trained = await h.ctrl.act({ actionType: 'TRAIN', targetStat: STATS[turn % STATS.length] });
        if (!trained) await h.ctrl.act({ actionType: 'REST' });
    }
    await clearBlocks(h);
}

const turnOf = (h: GenRig): number => h.port.record!.committed.currentTurn;
const rivalMeets = (h: GenRig): number => Object.values(h.port.record!.committed.rivalRecords ?? {}).reduce((s, r) => s + (r?.meetCount ?? 0), 0);

/** 入學＋走到指定回合（打斷點與結算照常處理） */
async function startAndPlayTo(clanUuid: string, untilTurn: number, snapshots?: Record<string, PersistedAcademyRecord>): Promise<GenRig> {
    const h = await genRig(clanUuid);
    if (!(await h.ctrl.enroll())) throw new Error(`入學失敗（${clanUuid}）：${h.toasts.join('｜')}`);
    await clearBlocks(h);
    if (snapshots) snapshots['enrolled'] = clone(h.port.record!);
    while (turnOf(h) < untilTurn) {
        const t = turnOf(h);
        await oneTurn(h, t);
        if (snapshots && turnOf(h) === MIDTERM_TURN && !snapshots['midterm-t18']) snapshots['midterm-t18'] = clone(h.port.record!);
        if (snapshots && turnOf(h) === PRE_FINALS_TURN && !snapshots['pre-finals-t35']) snapshots['pre-finals-t35'] = clone(h.port.record!);
        if (turnOf(h) === t) throw new Error(`回合卡住：${t}（${h.toasts.slice(-3).join('｜')}）`);
    }
    return h;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 宿敵種子只用 clan-rival-01（總PM 裁定③），中段前必須已有宿敵紀錄，否則直接失敗 */
async function scanSeed(): Promise<string> {
    const h = await startAndPlayTo(RIVAL_SEED, MIDTERM_TURN);
    const meets = rivalMeets(h);
    process.stdout.write(`[宿敵掃描] ${RIVAL_SEED} 中段前勁敵相遇 ${meets} 次\n`);
    if (meets > 0) return RIVAL_SEED;
    throw new Error(`${RIVAL_SEED} 中段前沒有宿敵紀錄，需另行處理`);
}

async function main(): Promise<void> {
    const clan = await scanSeed();
    process.stdout.write(`[採用種子] clanUuid=${clan}（入學種子 3klife-world|${clan}）\n`);
    const snaps: Record<string, PersistedAcademyRecord> = {};
    // 走到第 36 回合（尚未行動）：第 36 回合本身要行動，它的結算（endTurn）才設下 GRADUATION 打斷點
    const h = await startAndPlayTo(clan, GRADUATION_TURN, snaps);
    await oneTurn(h, GRADUATION_TURN);
    for (let w = 0; w < 5 && !h.port.record!.committed.graduated; w++) await tick(50);
    if (!h.port.record!.committed.graduated) throw new Error(`第 ${GRADUATION_TURN} 回合未結業`);
    snaps['graduated'] = clone(h.port.record!);
    for (const [name, rec] of Object.entries(snaps)) {
        const file = path.join(OUT_DIR, `academy-save-v64-${name}.json`);
        fs.writeFileSync(file, JSON.stringify(rec, null, 2) + '\n', 'utf8');
        process.stdout.write(`[寫出] ${file} turn=${rec.committed.currentTurn} graduated=${rec.committed.graduated}\n`);
    }
}

main().then(() => process.exit(0), (e) => { process.stderr.write(`失敗：${(e as Error).message}\n`); process.exit(1); });
