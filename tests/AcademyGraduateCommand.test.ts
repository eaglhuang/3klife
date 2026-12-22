/**
 * academy.graduate — 學府畢業改送命令（SRV-14 第 6.3 節；PROG-2-12701）
 *
 * 鎖住：命令結果（名冊、屆次傳承、清紀錄）與舊路徑 graduateFromAcademy 一致；
 * 沒有紀錄回 E380；紀錄未結業或學員不符回 E383；多帶欄位回 E103；登記為 B 級 cmd；
 * 結業規則抽成純函式（同輸入同輸出）。
 */
import { assert, TestSuite } from './TestRunner';
import { sessionAcademyRig } from './AcademyApiRig';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { prepareAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationRule';
import { isApiFail, type ApiResult } from '../assets/scripts/shared/api/ApiProtocol';
import { API_COMMANDS } from '../assets/scripts/shared/api/ApiCommands';

const CHILD = { id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: ['TRT_OLD'] } as unknown as GeneralConfig;

function graduated(overrides: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
    return { ...s, graduated: true, stats: { str: 210, lea: 180, int: 150, pol: 120, cha: 140 }, learnedTactics: ['TAC_LIAODI_JIXIAN'], ...overrides };
}

function makeSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.4);
    return session;
}

function commandSession(): { session: GameSession; rig: ReturnType<typeof sessionAcademyRig>; cmd: (args: Record<string, unknown>) => Promise<ApiResult<unknown>> } {
    const session = makeSession();
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const rig = sessionAcademyRig(session, bundle);
    let n = 0;
    return { session, rig, cmd: (args) => bundle.api.cmd('academy.graduate', args, { idemKey: `g-${++n}` }) };
}

const codeOf = (res: ApiResult<unknown>): string => (isApiFail(res) ? res.errorCode : 'OK');
const record = (committed: AcademyStateSnapshot): PersistedAcademyRecord => ({ committed, before: null, action: null, acknowledged: true }) as unknown as PersistedAcademyRecord;

export function createAcademyGraduateCommandSuite(): TestSuite {
    const suite = new TestSuite('academy.graduate (學府畢業命令 PROG-2-12701)');

    suite.test('登記為 B 級 cmd', () => {
        assert.equals('cmd', API_COMMANDS['academy.graduate'].kind);
        assert.equals('B', API_COMMANDS['academy.graduate'].tier);
    });

    suite.test('命令結果與舊路徑一致：名冊、屆次傳承、清掉修業紀錄', async () => {
        const old = makeSession();
        old.setAcademyRecord(record(graduated()));
        const oldResult = await old.graduateFromAcademy('child-a', graduated());
        const { session, rig, cmd } = commandSession();
        session.setAcademyRecord(record(graduated()));
        const res = await cmd({ generalId: 'child-a' });
        assert.equals('OK', codeOf(res));
        // skillMeta.at 是授予當下的時間戳（技能服務自帶），比對時拿掉
        const g = (x: GameSession) => JSON.stringify(x.roster.find((r) => r.id === 'child-a')).replace(/"at":\d+/g, '"at":0');
        assert.equals(g(old), g(session));
        assert.equals(JSON.stringify(old.lastAcademyGraduate), JSON.stringify(session.lastAcademyGraduate));
        assert.equals(null, session.getAcademyRecord());
        const out = (res as { result: { graduation: { grade: string } } }).result.graduation;
        assert.equals(oldResult!.grade, out.grade);
        // 畫面端出口 AcademyApiClient.graduate：已結業過的紀錄清掉了，再送一次被拒絕（不會重複結業）
        let threw = false;
        try { await rig.api.graduate('child-a'); } catch { threw = true; }
        assert.isTrue(threw);
    });

    suite.test('沒有紀錄回 E380；未結業或學員不符回 E383；多帶欄位回 E103', async () => {
        const { session, cmd } = commandSession();
        assert.equals('E380', codeOf(await cmd({ generalId: 'child-a' })));
        session.setAcademyRecord(record(graduated({ graduated: false })));
        assert.equals('E383', codeOf(await cmd({ generalId: 'child-a' })));
        session.setAcademyRecord(record(graduated()));
        assert.equals('E383', codeOf(await cmd({ generalId: 'child-b' })));
        assert.equals('E103', codeOf(await cmd({ generalId: 'child-a', snapshot: {} })));
        assert.isTrue(session.getAcademyRecord() !== null, '被拒絕時紀錄不動');
    });

    suite.test('結業規則是純函式：同輸入同輸出、不改傳入的武將', () => {
        const general = { ...CHILD };
        const before = JSON.stringify(general);
        const a = prepareAcademyGraduation(general, [general], graduated());
        const b = prepareAcademyGraduation(general, [general], graduated());
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(before, JSON.stringify(general));
    });

    suite.test('正式接法（技能與存檔都走 API）：結業命令不會把串行佇列卡死，且讀檔後結業結果在', async () => {
        const adapter = new MemoryStorageAdapter();
        const bundle = createLocalApi(new PlayerSaveService(adapter), { now: () => 1_000 });
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
        session.setSaveService(new ApiSaveGateway(bundle.api));
        session.setSkillApi(bundle.api);
        bundle.setSkillHost(session.skillHost);
        bundle.setAcademyHost(session.academyHost);
        session.setAcademyRecord(record(graduated()));
        const within = async <T>(work: Promise<T>): Promise<T | 'DEADLOCK'> => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            const guard = new Promise<'DEADLOCK'>((resolve) => { timer = setTimeout(() => resolve('DEADLOCK'), 3000); });
            try { return await Promise.race([work, guard]); } finally { if (timer) clearTimeout(timer); }
        };
        const res = await within(bundle.api.cmd('academy.graduate', { generalId: 'child-a' }, { idemKey: 'dl-g' }));
        assert.isTrue(res !== 'DEADLOCK', '3 秒內必須回來');
        assert.equals('OK', codeOf(res as ApiResult<unknown>));
        const reload = new GameSession();
        reload.setRosterStore(new InMemoryRosterStore([]));
        reload.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await reload.load());
        const g = reload.roster.find((x) => x.id === 'child-a')!;
        assert.isTrue((g.learnedTactics ?? []).indexOf('TAC_LIAODI_JIXIAN') >= 0, '戰法經 skill.grant 寫進名冊並落盤');
        assert.isTrue(!!(g as unknown as { graduationRating?: string }).graduationRating);
        assert.equals(null, reload.getAcademyRecord());
    });

    return suite;
}
