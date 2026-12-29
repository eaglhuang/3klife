// @spec-source → v66 併入前先關著的四個行為：關著時和 v65 相同，讀檔不改資料、不自動存檔
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { applyEraShift, createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setV66Switch, v66On, V66_DEFAULTS, type V66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function gen(id: string, extra: Partial<GeneralConfig> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'player', gender: '男', age: 30, hp: 900, str: 80, int: 60, lea: 70, pol: 50, cha: 50, luk: 40, ep: 70,
        maxLifespan: 90, vitality: 100, maxVitality: 100, fatherId: 'father', templateId: `${id}-1`, ...extra,
    } as unknown as GeneralConfig;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function build(store: MemoryStorageAdapter, roster: GeneralConfig[]): any {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore(roster));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(store));
    return s;
}

/** 存檔裡放一位已退役仍持虎符的 vet、一位被擒仍掛職的 cao，重新讀檔並數存檔次數 */
async function reload(): Promise<{ s: ReturnType<typeof build>; saves: number }> {
    const store = new MemoryStorageAdapter();
    const a = build(store, [gen('zhao'), gen('cao'), gen('vet')]);
    a.startNewGame(3);
    const card = { uid: 't1', templateId: 't1', quality: 'R', stars: 1, troopType: 'cavalry', source: 'reward', sourceGeneralUid: 'x' };
    await a.registerTallyCards([card]);
    await a.equipTally('t1', 'vet');
    assert.isTrue(a.assignGovernor('farming', 'cao').ok);
    assert.isTrue(a.setMagistrate('cao'));
    a._officerAppointments = { city: { taishou: 'cao' } };
    a._roster.replaceAll(a.roster.map((g: GeneralConfig) => (g.id === 'vet' ? { ...g, isMentorCard: true } : g.id === 'cao' ? { ...g, captivity: { nationId: 'wei', sinceSeason: 0 } } : g)));
    await a.save();
    const s = build(store, []);
    let saves = 0;
    const save = s.save.bind(s);
    s.save = (...args: unknown[]) => { saves += 1; return save(...args); };
    assert.isTrue(await s.load());
    return { s, saves };
}

async function withSwitch(name: V66Switch, run: () => Promise<void>): Promise<void> {
    setV66Switch(name, true);
    try { await run(); } finally { setV66Switch(name, null); }
}

export function createV66SwitchesSuite(): TestSuite {
    const suite = new TestSuite('V66Switches (併入前先關著的行為)');

    suite.test('四個都預設關（vacateDeadPosts、siegeCityFall 例外，預設開）；網址只在預覽版有效', () => {
        assert.isTrue(V66_DEFAULTS.vacateDeadPosts, 'vacateDeadPosts 公開預設開');
        for (const name of Object.keys(V66_DEFAULTS) as V66Switch[]) {
            if (name === 'vacateDeadPosts') continue;
            if (name === 'siegeCityFall') {
                assert.isTrue(v66On(name, ''), '預設開');
                assert.isFalse(v66On(name, `?a=1&${name}=0`), '=0 關');
                continue;
            }
            assert.isFalse(v66On(name, ''), name);
            assert.isTrue(v66On(name, `?a=1&${name}=1`), name);
            assert.isFalse(v66On(name, `?${name}=10`), name);
        }
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?tallyReclaim=1' };
        setPreviewUrlSwitches(false);
        try { assert.isFalse(v66On('tallyReclaim')); } finally { host.location = old; }
    });

    suite.test('關著：讀舊檔不收虎符、不清職務、不提示、不自動存檔', async () => {
        const { s, saves } = await reload();
        assert.equals('vet', s.tallyHoldings['t1']);
        assert.equals(1, s.governanceAssignments.length);
        assert.equals('cao', s.magistrateUid);
        assert.equals(0, s.takeTallyReclaimNotices().length);
        assert.equals(0, saves);
    });

    suite.test('開著：讀舊檔只改記憶體，仍不自動存檔', async () => {
        await withSwitch('tallyReclaim', async () => {
            const { s, saves } = await reload();
            assert.equals(null, s.tallyHoldings['t1']);
            assert.equals(1, s.takeTallyReclaimNotices().length);
            assert.equals(0, saves);
        });
        await withSwitch('vacatePosts', async () => {
            const { s, saves } = await reload();
            assert.equals(0, s.governanceAssignments.length);
            assert.equals(null, s.magistrateUid);
            assert.equals(0, saves);
        });
    });

    suite.test('城池新玩法開著、清職務關著：陣亡的人卸下官職，被擒的人保留', () => {
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?cityTribute=1' };
        setPreviewUrlSwitches(true);
        try {
            const s = build(new MemoryStorageAdapter(), []);
            s._roster.replaceAll([gen('dead', { status: 'dead' } as never), gen('cap', { captivity: { nationId: 'wei', sinceSeason: 0 } } as never)]);
            s._officerAppointments = { city: { taishou: 'dead', wenxueyuan: 'cap' } };
            s._vacateGonePosts();
            assert.equals('{"city":{"wenxueyuan":"cap"}}', JSON.stringify(s._officerAppointments));
        } finally { setPreviewUrlSwitches(false); host.location = old; }
    });

    suite.test('關著：天下大亂照舊規則，不看城表，也不多發提示', () => {
        setWorldTableOnForTest(true);
        try {
            const s = new GameSession();
            s.setAutoSave(false);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const raw = s as any;
            const base = createRivalWorld();
            const world = { ...base, nations: base.nations.map((n, i) => ({ ...n, territories: i === 0 ? 60 : 1 })) };
            const cities = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i}`, { ownerId: 'wu', garrison: 1 }]));
            let told = 0;
            raw._emit = (name: string) => { if (name === GAME_SESSION_EVENTS.EraReshuffled) told += 1; };
            for (let season = 1; season <= 24; season++) {
                raw._clock = { state: { ...raw._clock.state, totalSeasonsElapsed: season } };
                raw._worldSave = { ...raw._worldSave, worldCities: cities };
                raw._tickEraShift(world);
                assert.equals(JSON.stringify(applyEraShift(world, season, raw._territories.length)), JSON.stringify(raw._rivals), `第 ${season} 季`);
            }
            assert.equals(0, told);
        } finally { setWorldTableOnForTest(null); }
    });

    return suite;
}
