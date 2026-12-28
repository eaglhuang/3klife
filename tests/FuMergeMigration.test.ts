/**
 * FuMergeMigration.test.ts — 傅肜併傅彤：開關預設關；兩個都有時東西不可掉。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { FU_MERGE_ENABLED, migrateFuMerge, migrateFuMergeStores, setFuMergeForTest } from '../assets/scripts/core/storage/FuMergeMigration';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { decodeLordDict } from '../assets/scripts/shared/LordDeedsCodec';
import { record, recent } from '../assets/scripts/shared/LordDeedsStore';
import { putRelation, readLifeProfile, updateLifeProfile } from '../assets/scripts/shared/LifeProfileStore';
import { battleResumeSaveKey } from '../assets/scripts/core/systems/BattleResume';

const gen = (id: string, extra: Record<string, unknown> = {}): any => {
    // 傅肜已從資料移除：用傅彤的模板換回舊數值當舊存檔裡的那筆
    if (id === 'fu-shou') {
        return { ...gen('fu-tong'), id: 'fu-shou', name: '傅肜', str: 72, int: 48, lea: 62, pol: 40, cha: 63, luk: 45, hp: 1352, ep: 59, tacticSlots: [{ tacticId: 'tactic-tpl-tally-hundred-steps' }, { tacticId: 'tactic-tpl-you-qi-counter' }], ...extra };
    }
    const all = JSON.parse(fs.readFileSync('assets/resources/data/generals.json', 'utf8'));
    const list = Array.isArray(all) ? all : all.generals ?? all.data;
    return { ...JSON.parse(JSON.stringify(list.find((g: any) => g.id === id))), ...extra };
};

function both(): Record<string, any> {
    return {
        roster: [gen('fu-tong', { level: 5, learnedTactics: ['t-tong'] }), gen('fu-shou', { level: 9, merit: 30, learnedTactics: ['t-shou'] })],
        leadGeneralId: 'fu-shou',
        favoriteGeneralIds: ['fu-tong', 'fu-shou'],
        soulFragments: { 'fu-tong': { tp: 2 }, 'fu-shou': { tp: 3 } },
        tallyLoyalty: { 'fu-tong': { loyalty: 40 }, 'fu-shou': { loyalty: 70 } },
        tallyCards: { 'tally-death-fu-shou-4': { uid: 'tally-death-fu-shou-4', templateId: 'GEN_SHU_FU_SHOU', sourceGeneralUid: 'fu-shou' } },
        inventoryRecords: [
            { Inventory_ID: 'a', Item_Type: 'OTHER', slotId: 'weapon', equippedBy: 'fu-tong' },
            { Inventory_ID: 'b', Item_Type: 'OTHER', slotId: 'weapon', equippedBy: 'fu-shou' },
            { Inventory_ID: 'c', Item_Type: 'OTHER', slotId: 'armor', equippedBy: 'fu-shou' },
        ],
        friendships: { 'fu-shou': 12 },
        friendshipPairs: { 'fu-shou|guan-yu': 3 },
    };
}

const on = <T>(fn: () => T): T => {
    setFuMergeForTest(true);
    try { return fn(); } finally { setFuMergeForTest(true); }
};


const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const residual = (save: Record<string, unknown>): string[] => Object.entries(save)
    .filter(([k, v]) => k !== 'commandOutbox' && /fu-shou|傅肜|FU_SHOU/.test(JSON.stringify(v) ?? '')).map(([k]) => k);

let base: Promise<any> | null = null;
/** 推 120 季（30 年）的真存檔 */
function longSave(): Promise<any> {
    base ??= (async () => {
        const all = JSON.parse(fs.readFileSync('assets/resources/data/generals.json', 'utf8'));
        const list = Array.isArray(all) ? all : all.generals ?? all.data;
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setAutoSave(false);
        session.setRandomSource(() => 0.5);
        session.setGeneralTemplates(list);
        await session.startNewGameWithStarters(5, list, {});
        for (let i = 0; i < 120; i++) await session.advanceSeason();
        return clone(session.createSnapshot(new Date(0)));
    })();
    return base.then(clone);
}

/** 把存檔裡的某人整個換成舊 id；索引編碼欄位之後用正式入口重寫 */
function become(save: any, who: string, id: string, name: string): any {
    const oldName = save.roster.find((g: any) => g.id === who).name;
    for (const k of ['lordDict', 'lordDeeds', 'lordSum', 'lifeProfile']) delete save[k];
    const text = JSON.stringify(save).replace(new RegExp(`(?<=["|#_:])${who}(?=["|#_:])`, 'g'), id);
    const out = JSON.parse(text);
    const g = out.roster.find((x: any) => x.id === id);
    if (g.name === oldName) g.name = name;
    return out;
}

function addHistory(save: any, ids: string[], other: string): void {
    for (const id of ids) {
        record(save, id, { kind: 'gift', target: other, result: 'success', season: 3, atSec: 100 });
        record(save, other, { kind: 'visit', target: id, season: 4, atSec: 200 });
        updateLifeProfile(save, id, 'fine', (p) => putRelation(p, { target: other, kind: 'sworn', strength: 70, cause: 'N', season: 2 }));
        updateLifeProfile(save, other, 'fine', (p) => putRelation(p, { target: id, kind: 'companion', strength: 40, cause: 'N', season: 2 }));
    }
}

/** 傅肜可能出現的各種身分（欄位照存檔根名放） */
const SITUATIONS: Record<string, (s: any) => void> = {
    出征: (s) => { s.generalDispatch = { ...(s.generalDispatch ?? {}), probe: { generalId: 'fu-shou' } }; },
    學府: (s) => { s.academy = { ...(s.academy ?? {}), probe: ['fu-shou'] }; },
    出巡: (s) => { s.missionSave = { ...(s.missionSave ?? {}), probe: { generalIds: ['fu-shou'] } }; },
    被俘: (s) => { s.prison = { ...(s.prison ?? {}), probe: [{ generalId: 'fu-shou', name: '傅肜' }] }; },
    結親: (s) => { s.familyState = { ...(s.familyState ?? {}), probe: { 'fu-shou': { spouseId: 'fu-shou' } } }; },
    主將: (s) => { s.leadGeneralId = 'fu-shou'; },
    縣令: (s) => { s.magistrateUid = 'fu-shou'; s.governanceAssignments = { ...(s.governanceAssignments ?? {}), probe: 'fu-shou' }; },
    命令原文: (s) => { s.commandOutbox = [{ args: { generalId: 'fu-shou' } }]; },
};

export function createFuMergeMigrationSuite(): TestSuite {
    const suite = new TestSuite('FuMergeMigration 傅肜併傅彤');

    suite.test('開關預設開；關掉時原物件原樣回傳', () => {
        assert.isTrue(FU_MERGE_ENABLED);
        setFuMergeForTest(false);
        const save = both();
        assert.isTrue(migrateFuMerge(save) === save);
        setFuMergeForTest(true);
    });

    suite.test('兩個都有：留一筆傅彤，等級取高、功勳帶走、戰法一個不少、出戰格照傅彤', () => on(() => {
        const out = migrateFuMerge(both()) as any;
        assert.equals(1, out.roster.length);
        const g = out.roster[0];
        assert.equals('fu-tong', g.id);
        assert.equals(9, g.level);
        assert.equals(30, g.merit);
        assert.equals('tactic-insp-lance-thrust', g.tacticSlots[0].tacticId);
        for (const id of ['t-tong', 't-shou', 'tactic-tpl-tally-hundred-steps', 'tactic-tpl-you-qi-counter']) assert.isTrue(g.learnedTactics.includes(id), id);
    }));

    suite.test('本季好感淨額取較高、不相加；只有一人有紀錄就照那一筆', () => on(() => {
        const out = migrateFuMerge({ friendshipSeason: { season: 7, net: { 'fu-tong': 12, 'fu-shou': 8 } } }) as any;
        assert.equals(12, out.friendshipSeason.net['fu-tong']);
        assert.equals(7, out.friendshipSeason.season);
        const solo = migrateFuMerge({ friendshipSeason: { season: 7, net: { 'fu-shou': 25 } } }) as any;
        assert.equals(25, solo.friendshipSeason.net['fu-tong'], '超過上限照留＝本季用完');
    }));

    suite.test('行為次數：同季取高；跨季用較新的那筆；只有一人有紀錄照搬', () => on(() => {
        const run = (log: Record<string, unknown>): any => (migrateFuMerge({ friendshipActionLog: log }) as any).friendshipActionLog['fu-tong#talk'];
        const same = run({ 'fu-tong#talk': { season: 9, count: 1, last: 9 }, 'fu-shou#talk': { season: 9, count: 3, last: 9 } });
        assert.equals(3, same.count);
        for (const [tong, shou] of [[9, 2], [2, 9]]) {
            const mixed = run({ 'fu-tong#talk': { season: tong, count: tong === 9 ? 1 : 3, last: tong }, 'fu-shou#talk': { season: shou, count: shou === 9 ? 1 : 3, last: shou } });
            assert.equals(9, mixed.season);
            assert.equals(1, mixed.count);
            assert.equals(9, mixed.last);
        }
        assert.equals(2, run({ 'fu-shou#talk': { season: 4, count: 2, last: 4 } }).count);
    }));

    suite.test('兩個都有：碎片相加、忠誠取高、虎符兩張身分改到傅彤而代號不變、裝備只卸不刪', () => on(() => {
        const out = migrateFuMerge(both()) as any;
        assert.equals(5, out.soulFragments['fu-tong'].tp);
        assert.equals(70, out.tallyLoyalty['fu-tong'].loyalty);
        const tally = out.tallyCards['tally-death-fu-tong-4'];
        assert.equals('fu-tong', tally.sourceGeneralUid);
        assert.equals('GEN_SHU_FU_TONG', tally.templateId);
        assert.equals('tally-death-fu-tong-4', tally.uid);
        assert.equals(3, out.inventoryRecords.length);
        assert.equals('fu-tong', out.inventoryRecords[0].equippedBy);
        assert.isTrue(out.inventoryRecords[1].equippedBy === null);
        assert.equals('fu-tong', out.inventoryRecords[2].equippedBy);
        assert.equals(1, out.favoriteGeneralIds.length);
        assert.equals(12, out.friendships['fu-tong']);
        assert.equals(3, out.friendshipPairs['fu-tong|guan-yu']);
        assert.equals('fu-tong', out.leadGeneralId);
        assert.isFalse(JSON.stringify(out).includes('fu-shou'), '整份 0 殘留');
    }));

    suite.test('只有傅肜：改成傅彤、成長量保留；血緣欄位改指向；再跑一次不變', () => on(() => {
        const shou = gen('fu-shou', { str: 80 });
        const out = migrateFuMerge({ roster: [shou, { id: 'child-fu-shou-x-1', fatherId: 'fu-shou' }] }) as any;
        assert.equals('fu-tong', out.roster.find((g: any) => g.id === 'fu-tong')?.id);
        const g = out.roster.find((x: any) => x.id === 'fu-tong');
        assert.equals('傅彤', g.name);
        assert.equals(82, g.str);
        assert.equals(1368, g.hp);
        const child = out.roster.find((x: any) => x.id === 'child-fu-tong-x-1');
        assert.equals('fu-tong', child.fatherId);
        assert.equals(JSON.stringify(out), JSON.stringify(migrateFuMerge(out)));
    }));

    const check = async (save: any, before: number, label: string): Promise<any> => {
        const out = migrateFuMerge(save) as any;
        assert.equals('', residual(out).join(','), `${label}：殘留`);
        assert.equals(before, out.roster.length, `${label}：人數`);
        assert.equals(1, out.roster.filter((g: any) => g.id === 'fu-tong').length, `${label}：只有一位傅彤`);
        assert.equals(JSON.stringify(out), JSON.stringify(migrateFuMerge(out)), `${label}：重複讀檔不變`);
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setAutoSave(false);
        await session.applySnapshot(clone(out));
        assert.isTrue(session.roster.some((g) => g.id === 'fu-tong'), `${label}：讀得回來`);
        await session.advanceSeason();
        assert.equals('', residual(session.createSnapshot(new Date(0)) as any).join(','), `${label}：讀後換季`);
        return out;
    };

    suite.test('30 年存檔：只有傅肜／兩個都有／只有傅彤', async () => {
        const save = await longSave();
        assert.isTrue(save.gameTime.totalSeasonsElapsed >= 120, '前提：推滿 30 年');
        const [a, b, c] = save.roster.slice(1, 4).map((g: any) => g.id);
        const only = become(clone(save), a, 'fu-shou', '傅肜');
        addHistory(only, ['fu-shou'], c);
        const o = await check(only, save.roster.length, '只有傅肜');
        assert.equals('fu-tong', recent(o, c, 9).map((r) => r.target).join(','));
        assert.equals(1, recent(o, 'fu-tong', 9).length);
        assert.equals(c, readLifeProfile(o, 'fu-tong')?.relations[0]?.target);
        assert.equals('fu-tong', readLifeProfile(o, c)?.relations[0]?.target);

        const two = become(become(clone(save), b, 'fu-tong', '傅彤'), a, 'fu-shou', '傅肜');
        addHistory(two, ['fu-tong', 'fu-shou'], c);
        const t = await check(two, save.roster.length - 1, '兩個都有');
        assert.equals(2, recent(t, 'fu-tong', 9).length, '兩人的事蹟都在');
        assert.isTrue(recent(t, c, 9).every((r) => r.target === 'fu-tong'));
        assert.equals('fu-tong', readLifeProfile(t, c)?.relations[0]?.target);
        assert.equals(c, readLifeProfile(t, 'fu-tong')?.relations[0]?.target);

        const tong = become(clone(save), b, 'fu-tong', '傅彤');
        assert.isTrue(migrateFuMerge(tong) === tong, '只有傅彤：原物件原樣');
    });

    suite.test('各種身分下都改到傅彤、0 殘留；命令原文不動', async () => {
        const save = await longSave();
        const only = become(save, save.roster[1].id, 'fu-shou', '傅肜');
        for (const set of Object.values(SITUATIONS)) set(only);
        const out = migrateFuMerge(only) as any;
        assert.equals('', residual(out).join(','));
        assert.equals('fu-tong', out.leadGeneralId);
        assert.equals('fu-tong', out.magistrateUid);
        assert.equals('fu-tong', out.generalDispatch.probe.generalId);
        assert.equals('fu-tong', out.prison.probe[0].generalId);
        assert.equals('fu-tong', out.familyState.probe['fu-tong'].spouseId);
        assert.equals('fu-shou', out.commandOutbox[0].args.generalId);
    });

    suite.test('已逝世：只有傅肜照樣改名；一死一活時留下在世的那位', () => on(() => {
        const dead = migrateFuMerge({ roster: [gen('fu-shou', { status: 'dead' })] }) as any;
        assert.equals('dead', dead.roster[0].status);
        assert.equals('fu-tong', dead.roster[0].id);
        for (const [tong, shou] of [['dead', 'active'], ['active', 'dead']]) {
            const out = migrateFuMerge({ roster: [gen('fu-tong', { status: tong }), gen('fu-shou', { status: shou, level: 7 })] }) as any;
            assert.equals(1, out.roster.length);
            assert.equals('active', out.roster[0].status);
            assert.equals(7, out.roster[0].level);
        }
    }));

    suite.test('讀檔時快照外的儲存一起併，沒有舊 id 的不寫回', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        await adapter.set('player.save', await longSave());
        await adapter.set('generals_active', [gen('fu-tong'), gen('fu-shou', { level: 9 })]);
        await adapter.set('generals_active_ids', ['fu-shou', 'fu-tong']);
        for (const key of ['mentor_cards', 'spirit_cards', 'generals_archive_l5', 'compact_ancestors', 'pending_delete_queue', 'cold_archive_season_2_Q1']) {
            await adapter.set(key, [{ generalId: 'fu-shou', name: '傅肜' }]);
        }
        await service.load();
        assert.equals(1, (await adapter.get<any[]>('generals_active'))!.length);
        assert.equals('["fu-tong"]', JSON.stringify(await adapter.get('generals_active_ids')));
        for (const key of ['mentor_cards', 'spirit_cards', 'generals_archive_l5', 'compact_ancestors', 'pending_delete_queue', 'cold_archive_season_2_Q1']) {
            assert.equals('[{"generalId":"fu-tong","name":"傅彤"}]', JSON.stringify(await adapter.get(key)), key);
        }
    });

    suite.test('兩人各占一格：只留先開始的；俘虜重複移除、碎片併入', () => on(() => {
        const occ = (personId: string, since: number) => ({ personId, kind: 'academy', refId: personId, since, until: null });
        const job = (generalId: string, startedAtMs: number) => ({ jobId: generalId, generalId, startedAtMs });
        const captive = (targetUid: string) => ({ targetUid, targetName: 'x' });
        const count = (v: unknown): number => JSON.stringify(v).split('"fu-tong"').length - 1;
        const out = migrateFuMerge({
            roster: [gen('fu-tong')],
            occupancy: [occ('fu-tong', 9), occ('fu-shou', 3), occ('guan-yu', 1)],
            generalDispatch: { active: [job('fu-tong', 5), job('fu-shou', 8)], completed: [], cooldowns: {} },
            governanceAssignments: [{ task: 'a', generalUid: 'fu-shou' }, { task: 'b', generalUid: 'fu-tong' }],
            prison: { prisoners: [captive('fu-shou'), captive('guan-yu')], pending: [{ record: captive('fu-shou'), target: { id: 'fu-shou' } }] },
            soulFragments: { 'fu-shou': 4, 'fu-tong': 3 },
            sortiePresets: { a: { generalIds: ['fu-shou', 'guan-yu', 'fu-tong'] } },
        }) as any;
        assert.equals('fu-tong:3,guan-yu:1', out.occupancy.map((r: any) => `${r.personId}:${r.since}`).join(','));
        assert.equals(1, out.generalDispatch.active.length);
        assert.equals(5, out.generalDispatch.active[0].startedAtMs);
        assert.equals('b', out.governanceAssignments.map((r: any) => r.task).join(','));
        assert.equals('guan-yu', out.prison.prisoners.map((r: any) => r.targetUid).join(','));
        assert.equals(0, out.prison.pending.length);
        assert.equals(7, out.soulFragments['fu-tong']);
        assert.equals(1, count(out.sortiePresets), '同一隊只出現一次');
        assert.equals('', residual(out).join(','));
        assert.equals(JSON.stringify(out), JSON.stringify(migrateFuMerge(out)), '重複讀檔不再加碎片');
        // 沒有我方、兩位都被俘：留一筆
        const both2 = migrateFuMerge({ roster: [], prison: { prisoners: [captive('fu-shou'), captive('fu-tong')] } }) as any;
        assert.equals(1, both2.prison.prisoners.length);
    }));

    suite.test('孩子的父母、師長變成同一人：原資料兩筆都留，重跑不變；其他 id 清單照舊去重', () => on(() => {
        const save: any = {
            roster: [gen('guan-yu', { mentorIds: ['fu-shou', 'fu-tong'], parentIds: ['fu-tong', 'fu-shou'] })],
            generals_active_ids: ['fu-shou', 'fu-tong', 'guan-yu'],
        };
        const out = migrateFuMerge(save) as any;
        assert.equals('fu-tong,fu-tong', out.roster[0].mentorIds.join(','));
        assert.equals('fu-tong,fu-tong', out.roster[0].parentIds.join(','));
        assert.equals('fu-tong,guan-yu', out.generals_active_ids.join(','));
        assert.equals(JSON.stringify(out), JSON.stringify(migrateFuMerge(out)));
    }));

    suite.test('兩人一個當學生、一個當教官：不論誰先開始都留教官', () => on(() => {
        for (const [student, teacher] of [['fu-shou', 'fu-tong'], ['fu-tong', 'fu-shou']]) {
            const out = migrateFuMerge({
                occupancy: [
                    { personId: student, kind: 'academy', refId: 'academy:x', since: 1, until: null },
                    { personId: teacher, kind: 'mentorAssign', refId: 'card', since: 5, until: null },
                ],
            }) as any;
            assert.equals('mentorAssign', out.occupancy.map((r: any) => r.kind).join(','), student);
            assert.equals('fu-tong', out.occupancy[0].personId);
        }
    }));

    suite.test('兩人彼此的成對資料：合併後不可自己配自己，其他人的照留', () => on(() => {
        const save: any = {
            roster: [gen('fu-tong', { mentorIds: ['fu-shou', 'guan-yu'] }), gen('fu-shou', { mentorIds: ['fu-tong'], fatherId: 'fu-tong' })],
            dynamicRelations: [{ uidA: 'fu-shou', uidB: 'fu-tong' }, { uidA: 'fu-shou', uidB: 'guan-yu' }],
            relationEventKeys: ['s1#e#fu-shou|fu-tong', 's1#e#fu-shou|guan-yu'],
            friendshipPairs: { 'fu-shou|fu-tong': 5, 'fu-shou|guan-yu': 3 },
            friendshipActionLog: { 'fu-shou|fu-tong#spar': { season: 1, count: 1, last: 1 }, 'fu-shou|guan-yu#spar': { season: 1, count: 1, last: 1 } },
            familySynergy: { pairs: { 'fu-shou__fu-tong': { recentCount: 1 }, 'fu-shou__guan-yu': { recentCount: 2 } }, finalizedIds: [] },
            pedigreeProbes: ['fu-shou__fu-tong'],
            lifeBonds: [{ a: 'fu-shou', b: 'fu-tong', kind: 'confidant', seasonIndex: 1 }, { a: 'fu-shou', b: 'guan-yu', kind: 'confidant', seasonIndex: 1 }],
            lifeStory: {
                pairs: { 'fu-shou|fu-tong': [], 'fu-shou|guan-yu': [] },
                big: [{ actorId: 'fu-shou', targetId: 'fu-tong', causeIndex: null }, { actorId: 'fu-shou', targetId: 'guan-yu', causeIndex: 0 }, { actorId: 'fu-tong', targetId: null, causeIndex: 1 }],
            },
            swornPacts: {
                pacts: [{ pactId: 'a', swornBrotherIds: ['fu-shou', 'fu-tong'] }, { pactId: 'b', swornBrotherIds: ['fu-shou', 'fu-tong', 'guan-yu'], severedBy: { offenderId: 'fu-shou', victimId: 'fu-tong' } }],
                severedPairs: ['fu-shou|fu-tong', 'fu-shou|guan-yu'],
            },
            idleProposals: { ledger: { season: 1, entries: [{ generalId: 'fu-shou', partnerId: 'fu-tong' }, { generalId: 'fu-shou', partnerId: 'guan-yu' }] }, energy: {} },
            generalMind: {
                events: { 'fu-shou': [{ id: 'm', partnerId: 'fu-tong' }] },
                ledger: { 'fu-shou': { partners: { 'fu-tong': { together: 1 }, 'guan-yu': { together: 2 } }, grudges: ['fu-tong', 'guan-yu'] } },
            },
        };
        const out = migrateFuMerge(save) as any;
        const text = JSON.stringify(out);
        for (const sep of ['|', '__']) assert.isFalse(text.includes(`fu-tong${sep}fu-tong`), sep);
        assert.equals('guan-yu', out.roster[0].mentorIds.join(','));
        assert.isTrue(out.roster[0].fatherId === undefined);
        assert.equals('guan-yu', out.dynamicRelations.map((r: any) => r.uidB).join(','));
        assert.equals(1, out.relationEventKeys.length);
        assert.equals(3, out.friendshipPairs['fu-tong|guan-yu']);
        assert.equals(1, Object.keys(out.friendshipActionLog).length);
        assert.equals(2, out.familySynergy.pairs['fu-tong__guan-yu'].recentCount);
        assert.equals(1, out.lifeBonds.length);
        assert.equals('fu-tong|guan-yu', Object.keys(out.lifeStory.pairs).join(','));
        assert.equals('[null,0]', JSON.stringify(out.lifeStory.big.map((e: any) => e.causeIndex)));
        assert.equals('b', out.swornPacts.pacts.map((p: any) => p.pactId).join(','));
        assert.isTrue(out.swornPacts.pacts[0].severedBy === undefined);
        assert.equals('fu-tong|guan-yu', out.swornPacts.severedPairs.join(','));
        assert.equals('guan-yu', out.idleProposals.ledger.entries.map((e: any) => e.partnerId).join(','));
        assert.isTrue(out.generalMind.events['fu-tong'][0].partnerId === undefined);
        assert.equals('guan-yu', Object.keys(out.generalMind.ledger['fu-tong'].partners).join(','));
        assert.equals('guan-yu', out.generalMind.ledger['fu-tong'].grudges.join(','));
    }));

    suite.test('兩人彼此的事蹟、生活圈關係與大事、撞上紀錄：合併後不指向自己', () => on(() => {
        for (const only of [false, true]) {
            const save: any = {};
            for (const [a, b] of [['fu-shou', 'fu-tong'], ['fu-tong', 'fu-shou'], ['fu-shou', 'guan-yu']]) {
                if (only && a === 'fu-tong') continue;
                record(save, a, { kind: 'gift', target: b, result: 'success', season: 3, atSec: 100 });
                updateLifeProfile(save, a, 'fine', (p) => {
                    putRelation(p, { target: b, kind: 'sworn', strength: 70, cause: 'N', season: 2 });
                    p.events.push({ type: 'sworn', target: b, season: 2 } as any);
                });
            }
            // 撞上紀錄用字典編號：兩人都要先在字典裡
            record(save, 'guan-yu', { kind: 'visit', target: 'fu-shou', season: 4, atSec: 200 });
            const dict: string[] = decodeLordDict(save.lordDict).ids;
            const at = (id: string): string => dict.indexOf(id).toString(36);
            save.lifeProfile.e = [`${at('fu-shou')}.${at('fu-tong')}.1.2.0`, `${at('fu-shou')}.${at('guan-yu')}.1.2.0`].join(',');
            const out = migrateFuMerge(save) as any;
            assert.equals('guan-yu', recent(out, 'fu-tong', 9).map((r) => r.target).join(','), '事蹟');
            const profile = readLifeProfile(out, 'fu-tong')!;
            assert.equals('guan-yu', profile.relations.map((r) => r.target).join(','), '關係');
            assert.equals('guan-yu', profile.events.map((e) => e.target).join(','), '大事');
            assert.equals(1, out.lifeProfile.e.split(',').length, '撞上紀錄');
        }
    }));

    suite.test('兩人各對第三人：同一對同一種類併一筆，數值取高不相加、起始取早；與傅無關的多筆照舊', () => on(() => {
        const dyn = (uidA: string, intimacy: number, createdSeason: number, type = 'COMRADE') => ({ uidA, uidB: 'guan-yu', type, intimacy, createdSeason, decayRate: 1 });
        const other = { uidA: 'guan-yu', uidB: 'zhang-fei', type: 'COMRADE', intimacy: 9, createdSeason: 1, decayRate: 1 };
        const save: any = {
            dynamicRelations: [dyn('fu-tong', 30, 8), dyn('fu-shou', 50, 3), dyn('fu-shou', 20, 1, 'DYNAMIC_SWORN'), other, other],
            lifeBonds: [{ a: 'fu-shou', b: 'guan-yu', kind: 'married', seasonIndex: 9 }, { a: 'fu-tong', b: 'guan-yu', kind: 'confidant', seasonIndex: 2 }],
            swornPacts: {
                pacts: [
                    { pactId: 'PACT-5-fu-tong+guan-yu', swornBrotherIds: ['fu-tong', 'guan-yu'], isPactActive: true, createdSeason: 5 },
                    { pactId: 'PACT-2-fu-shou+guan-yu', swornBrotherIds: ['fu-shou', 'guan-yu'], isPactActive: false, createdSeason: 2, severedBy: { offenderId: 'guan-yu', victimId: 'fu-shou', season: 4 } },
                ],
                severedPairs: ['fu-shou|guan-yu', 'fu-tong|guan-yu'],
            },
            relationEventKeys: ['s1#e#fu-shou|guan-yu', 's1#e#fu-tong|guan-yu', 's2#e#fu-shou|guan-yu'],
            pedigreeProbes: ['fu-shou__guan-yinping', 'fu-tong__guan-yinping'],
            idleProposals: { ledger: { season: 1, entries: [{ generalId: 'fu-tong', status: 'pending', lineIdx: 0 }, { generalId: 'fu-shou', status: 'accepted', lineIdx: 1 }, { generalId: 'guan-yu', status: 'pending' }] }, energy: {} },
            lifeStory: { pairs: { 'fu-shou|guan-yu': [{ season: 2 }, { season: 4 }], 'fu-tong|guan-yu': [{ season: 3 }, { season: 4 }] }, big: [] },
            generalMind: {
                events: { 'fu-tong': [{ id: 'm1', season: 3 }], 'fu-shou': [{ id: 'm1', season: 3 }] },
                ledger: { 'guan-yu': { partners: { 'fu-tong': { together: 2, wins: 1, lastSeason: 3 }, 'fu-shou': { together: 5, wins: 0, lastSeason: 2 } }, grudges: ['fu-tong', 'fu-shou'] } },
            },
        };
        const out = migrateFuMerge(save) as any;
        assert.equals('fu-tong:COMRADE:50:3,fu-tong:DYNAMIC_SWORN:20:1,guan-yu:COMRADE:9:1,guan-yu:COMRADE:9:1',
            out.dynamicRelations.map((r: any) => `${r.uidA}:${r.type}:${r.intimacy}:${r.createdSeason}`).join(','));
        assert.equals('married:9', out.lifeBonds.map((r: any) => `${r.kind}:${r.seasonIndex}`).join(','));
        const pact = out.swornPacts.pacts[0];
        assert.equals(1, out.swornPacts.pacts.length);
        assert.equals(2, pact.createdSeason);
        assert.isFalse(pact.isPactActive);
        assert.equals(4, pact.severedBy.season);
        assert.equals(1, out.swornPacts.severedPairs.length);
        assert.equals(2, out.relationEventKeys.length);
        assert.equals(1, out.pedigreeProbes.length);
        assert.equals('fu-tong:accepted,guan-yu:pending', out.idleProposals.ledger.entries.map((e: any) => `${e.generalId}:${e.status}`).join(','));
        assert.equals('2,3,4,4', out.lifeStory.pairs['fu-tong|guan-yu'].map((e: any) => e.season).join(','), '流水不併');
        assert.equals(2, out.generalMind.events['fu-tong'].length, '流水不併');
        const partner = out.generalMind.ledger['guan-yu'].partners['fu-tong'];
        assert.equals('5:1:3', `${partner.together}:${partner.wins}:${partner.lastSeason}`);
        assert.equals(1, out.generalMind.ledger['guan-yu'].grudges.length);
        assert.equals(JSON.stringify(out), JSON.stringify(migrateFuMerge(out)));
    }));

    suite.test('生活圈關係對兩人各一筆：同種類併一筆，不同種類與大事流水照留', () => on(() => {
        const save: any = {};
        updateLifeProfile(save, 'guan-yu', 'fine', (p) => {
            putRelation(p, { target: 'fu-tong', kind: 'grudge', strength: -30, cause: 'N', season: 5 });
            putRelation(p, { target: 'fu-shou', kind: 'grudge', strength: -80, cause: 'N', season: 2 });
            p.events.push({ type: 'defeat', target: 'fu-tong', season: 2 } as any, { type: 'defeat', target: 'fu-shou', season: 2 } as any);
        });
        for (const [id, strength, season] of [['fu-tong', 40, 6], ['fu-shou', 70, 3]] as const) {
            updateLifeProfile(save, id, 'fine', (p) => {
                putRelation(p, { target: 'guan-yu', kind: 'sworn', strength, cause: 'N', season });
                p.events.push({ type: 'sworn', target: 'guan-yu', season: 1 } as any);
            });
        }
        const out = migrateFuMerge(save) as any;
        const list = (id: string): string => readLifeProfile(out, id)!.relations.map((r) => `${r.target}:${r.strength}:${r.season}`).join(',');
        assert.equals('fu-tong:-80:5', list('guan-yu'), '衰減用的季取晚');
        assert.equals('guan-yu:70:6', list('fu-tong'), '衰減用的季取晚');
        assert.equals(2, readLifeProfile(out, 'guan-yu')!.events.length, '大事不併');
        assert.equals(2, readLifeProfile(out, 'fu-tong')!.events.length, '大事不併');
    }));

    suite.test('生活圈羈絆同類兩筆：喪偶季（再婚冷卻）取晚，結親／知己季取早', () => on(() => {
        const bond = (a: string, b: string, kind: string, seasonIndex: number) => ({ a, b, kind, seasonIndex });
        const out = migrateFuMerge({ lifeBonds: [
            bond('fu-tong', 'w', 'widowed', 4), bond('fu-shou', 'w', 'widowed', 9),
            bond('fu-tong', 'm', 'married', 7), bond('fu-shou', 'm', 'married', 2),
            bond('fu-tong', 'c', 'confidant', 7), bond('fu-shou', 'c', 'confidant', 2),
        ] }) as any;
        assert.equals('w:9,m:2,c:2', out.lifeBonds.map((r: any) => `${r.b}:${r.seasonIndex}`).join(','));
    }));

    suite.test('戰鬥暫存：隊伍裡有傅肜的舊暫存對不上（指紋不同），其餘不受影響', () => {
        const key = (team: string): string => battleResumeSaveKey({ saveId: 'x', season: 1, leadId: 'a', leadProgress: '[]', rosterIds: [], cityTroops: 0, team });
        assert.isTrue(key('fu-shou') !== key('fu-tong'));
        assert.equals(key('guan-yu'), key('guan-yu'));
    });

    suite.test('壞列（null、非字串）不可讓整份存檔讀不進：好的資料照併', () => {
        const row = { targetUid: 'fu-shou' };
        const count = { season: 3, count: 2, last: 3 };
        const out = migrateFuMerge({
            roster: [null, gen('fu-shou'), gen('fu-tong')],
            prison: { prisoners: [null, row], pending: [null, { record: null }, { record: row }] },
            occupancy: [null, { personId: 'fu-shou', since: 1 }, { personId: 'fu-tong', since: 2 }],
            generalDispatch: { active: [null, { generalId: 'fu-shou', startedAtMs: 1 }] },
            governanceAssignments: [null, { generalUid: 'fu-shou' }, { generalUid: 'fu-tong' }],
            friendshipActionLog: { 'fu-tong#gift': null, 'fu-shou#gift': count, 'fu-tong#talk': count, 'fu-shou#talk': null },
            lordSum: { 'fu-tong': 7, 'fu-shou': null },
            lordDeeds: { 'fu-tong': null, 'fu-shou': 7 },
        }) as any;
        assert.equals(1, out.roster.filter((g: any) => g?.id === 'fu-tong').length);
        assert.equals(1, out.occupancy.filter((r: any) => r?.personId === 'fu-tong').length);
        assert.equals(1, out.governanceAssignments.filter((r: any) => r?.generalUid === 'fu-tong').length);
        assert.equals('fu-tong', out.generalDispatch.active[1].generalId);
        assert.equals(JSON.stringify({ 'fu-tong#gift': count, 'fu-tong#talk': count }), JSON.stringify(out.friendshipActionLog));
    });

    suite.test('快照外儲存寫不進去：不丟錯、其他鍵照併，下次再試就補上', async () => {
        const data: Record<string, unknown> = { generals_active_ids: ['fu-shou'], mentor_cards: ['fu-shou'] };
        let full = true;
        const store = {
            get: async <T>(key: string): Promise<T | null> => (data[key] ?? null) as T | null,
            set: async <T>(key: string, value: T): Promise<void> => {
                if (full && key === 'generals_active_ids') throw new Error('QuotaExceededError');
                data[key] = value;
            },
        };
        await migrateFuMergeStores(store);
        assert.equals('fu-shou', String(data.generals_active_ids));
        assert.equals('fu-tong', String(data.mentor_cards));
        full = false;
        await migrateFuMergeStores(store);
        assert.equals('fu-tong', String(data.generals_active_ids));
    });

    return suite;
}
