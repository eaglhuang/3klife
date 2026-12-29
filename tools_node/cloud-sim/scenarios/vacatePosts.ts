/**
 * 情境：vacatePosts（武將離開後卸主事、縣令、出征支援、官職）× 被擒（cityTribute 開）。
 * 開：被擒後官職／主事／縣令全卸，存讀後仍卸，釋放回來不自動復職，該職位可派他人。
 * 關：被擒者官職保留（F2），存讀後仍在，釋放回來仍在職；主事／縣令照實記錄。
 * 另驗 cityTribute 關、vacatePosts 關：舊行為不丟例外。
 * 每個檢查不過就記下，最後 process.exit(1)；全過 exit 0。開關用完 setV66Switch(name, null) 還原。
 */
import { setV66Switch } from '../../../assets/scripts/core/systems/V66Switches';
import { GameSession, InMemoryRosterStore } from '../../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { Faction } from '../../../assets/scripts/core/config/Constants';
import { createRivalWorld } from '../../../assets/scripts/core/systems/RivalNations';
import { setWorldTableOnForTest } from '../../../assets/scripts/core/world/CityStartOwners';
import { officialPostsOfCity } from '../../../assets/scripts/core/systems/OfficerPostSuggest';
import type { GeneralConfig } from '../../../assets/scripts/core/models/GeneralUnit';

const failures: string[] = [];
function check(ok: boolean, msg: string): void {
    if (!ok) { failures.push(msg); console.log(`  [不通過] ${msg}`); }
}

/** 同 tests/LeadReplacement.test.ts 的 person() */
function person(id: string, over: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40, generalFame: 0, generalRank: 0, ...over,
    } as unknown as GeneralConfig;
}

/** 同 tests/LeadReplacement.test.ts：呂布（lvbu 國）邦交 -30，擒獲後才有關押機會 */
async function makeSession(adapter: MemoryStorageAdapter, roster: GeneralConfig[]): Promise<GameSession> {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore(roster));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setAutoSave(false);
    s.setGeneralTemplates([person('lu-bu', { cha: 90, luk: 80 })]);
    const world = createRivalWorld();
    await s.setRivals({ nations: world.nations.map((n) => (n.id === 'lvbu' ? { ...n, relation: -30 } : n)) });
    return s;
}

/** 同 tests/OfficerAppointModel.test.ts 的 sessionWithCities()：先換一季讓城表生成，再把前兩城給玩家 */
async function sessionWithCities(adapter: MemoryStorageAdapter, roster: GeneralConfig[]): Promise<GameSession> {
    const s = await makeSession(adapter, roster);
    s.setRandomSource(() => 0.5);
    await s.advanceSeason();
    const save = (s as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown } })._worldSave;
    // 非玩家城輪流分給各諸侯（全給一家會超過九成，觸發舊規則天下大亂重排、清掉玩家城）
    const lords = createRivalWorld().nations.map((n) => n.id);
    Object.keys(save.worldCities).forEach((id, i) => { save.worldCities[id].ownerId = i < 2 ? 'player' : lords[i % lords.length]; });
    save.worldWars = [];
    s.setRandomSource(() => 0.99);
    return s;
}

/** cao 的主事位（沒有就 null）；用公開的 officerAppointments 讀 */
function postOf(s: GameSession, generalId: string): string | null {
    const raw = (s as unknown as { _officerAppointments: Record<string, Record<string, string>> })._officerAppointments;
    for (const [cityId, posts] of Object.entries(raw)) {
        for (const [postId, gid] of Object.entries(posts as Record<string, string>)) {
            if (gid === generalId) return `${cityId}/${postId}`;
        }
    }
    return null;
}

/** 讀出 cao 目前狀態的摘要字串 */
function stateOf(s: GameSession): string {
    return `官職=${postOf(s, 'cao') ?? '無'}，縣令=${s.magistrateUid ?? '無'}，太守／主事=${s.governanceAssignments.length}筆，被擒=${s.captivityInfoOf('cao') ? '是' : '否'}`;
}

/** 擒獲：cao 戰敗被呂布擒，骰子走到「關押」（同 LeadReplacement 的 IMPRISON 骰） */
async function captureCao(s: GameSession): Promise<void> {
    const rolls = [0.5, 0.9, 0.9];
    let i = 0;
    s.setRandomSource(() => (i < rolls.length ? rolls[i++] : 0.99));
    await s.recordBattle(['cao'], 'enemy-win', {
        stageId: 's1',
        generalCaptures: [{
            capturedFaction: Faction.Player, capturedGeneralId: 'cao', capturedTemplateId: null,
            captorGeneralId: null, captorTemplateId: 'lu-bu', cause: 'troop', tutorial: false, turn: 3,
        }],
    });
    s.setRandomSource(() => 0.99);
}

/** 城表摘要（城數與玩家城），比對存前／讀後用 */
function cityTable(s: GameSession): string {
    const w = (s as unknown as { _worldSave: { worldCities?: Record<string, { ownerId: string }> } })._worldSave.worldCities ?? {};
    const ids = Object.keys(w).sort();
    return `${ids.length}城 player=[${ids.filter((i) => w[i].ownerId === 'player').join(',')}]`;
}

/** s.save() → 新 session load()；新 session 不呼叫 setRivals（它會寫檔，見 GameSession.ts:6906） */
async function reload(s: GameSession, adapter: MemoryStorageAdapter): Promise<GameSession> {
    const before = cityTable(s);
    await s.save();
    const b = new GameSession(5);
    b.setRosterStore(new InMemoryRosterStore([]));
    b.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    b.setSaveService(new PlayerSaveService(adapter));
    b.setAutoSave(false);
    b.setGeneralTemplates([person('lu-bu', { cha: 90, luk: 80 })]);
    check(await b.load(), '讀檔 load() 應成功');
    check(cityTable(b) === before, `讀檔後城表應同存前：存前 ${before}，讀後 ${cityTable(b)}`);
    b.setRandomSource(() => 0.99);
    return b;
}

/** 開或關 vacatePosts，cityTribute 一律開。回傳一行摘要 */
async function scenarioCaptive(vacate: boolean): Promise<string> {
    const label = vacate ? '開' : '關';
    console.log(`情境（vacatePosts ${label}，cityTribute 開，cao 任官職＋主事＋縣令後被擒）`);
    setV66Switch('cityTribute', true);
    setV66Switch('vacatePosts', vacate);
    setWorldTableOnForTest(true);
    try {
        const adapter = new MemoryStorageAdapter();
        const s = await sessionWithCities(adapter, [person('zhao', { faction: 'player' }), person('cao', { faction: 'player', fatherId: 'father' })]);
        s.setRandomSource(() => 0.99);
        const city = s.officerPostCities()[0];
        const post = officialPostsOfCity(city).find((p) => p.id === 'taishou') ?? officialPostsOfCity(city)[0];
        check(!!post, `${label}：城 ${city.cityId} 沒有可任的官職`);
        if (!post) return `${label}：無官職可任`;
        const appointed = s.setOfficerAppointment(city.cityId, post.id, 'cao');
        check(appointed.ok === true, `${label}：cao 應能任 ${city.cityId}/${post.id}，實際 ${JSON.stringify(appointed)}`);
        check(s.assignGovernor('farming', 'cao').ok === true, `${label}：cao 應能任內政（太守）`);
        check(s.setMagistrate('cao') === true, `${label}：cao 應能任縣令`);
        console.log(`  任命後：${stateOf(s)}`);

        await captureCao(s);
        console.log(`  被擒後：${stateOf(s)}`);
        check(s.captivityInfoOf('cao') !== null, `${label}：cao 應已被擒（關押）`);
        const afterCapture = stateOf(s);

        await s.advanceSeason();
        const b1 = await reload(s, adapter);
        console.log(`  換 1 季、存讀後：${stateOf(b1)}`);
        check(b1.captivityInfoOf('cao') !== null, `${label}：存讀後 cao 仍應被擒`);
        const afterReload = stateOf(b1);

        // 再換季直到釋放（關押 4 季）
        let release = 0;
        while (b1.captivityInfoOf('cao') && release < 6) { await b1.advanceSeason(); release++; }
        console.log(`  再換 ${release} 季釋放後：${stateOf(b1)}`);
        check(b1.captivityInfoOf('cao') === null, `${label}：cao 應已釋放`);
        const afterRelease = stateOf(b1);

        if (vacate) {
            check(postOf(s, 'cao') === null && postOf(b1, 'cao') === null, `${label}：被擒後官職應卸`);
            check(s.magistrateUid === null && b1.magistrateUid === null, `${label}：被擒後縣令應卸`);
            check(s.governanceAssignments.length === 0 && b1.governanceAssignments.length === 0, `${label}：被擒後主事（太守）應卸`);
            check(postOf(b1, 'cao') === null, `${label}：釋放回來不應自動復職`);
            const re = b1.setOfficerAppointment(city.cityId, post.id, 'zhao');
            check(re.ok === true, `${label}：該職位應可派 zhao，實際 ${JSON.stringify(re)}`);
            console.log(`  派 zhao 到 ${city.cityId}/${post.id}（讀回的 b1）：${re.ok ? '成功' : '失敗'}`);
        } else {
            check(postOf(s, 'cao') === `${city.cityId}/${post.id}`, `${label}：被擒後官職應保留（F2）`);
            check(postOf(b1, 'cao') === `${city.cityId}/${post.id}`, `${label}：存讀後官職應仍在`);
            check(postOf(b1, 'cao') === `${city.cityId}/${post.id}`, `${label}：釋放回來仍應在職`);
        }
        return `${label}：擒後[${afterCapture}]；存讀後[${afterReload}]；釋放後[${afterRelease}]`;
    } finally {
        setV66Switch('cityTribute', null);
        setV66Switch('vacatePosts', null);
        setWorldTableOnForTest(null);
    }
}

/** cityTribute 關、vacatePosts 關：被擒、換季、存讀都不丟例外 */
async function scenarioOldBehavior(): Promise<void> {
    console.log('情境（cityTribute 關、vacatePosts 關，舊行為不丟例外）');
    setV66Switch('cityTribute', false);
    setV66Switch('vacatePosts', false);
    try {
        const adapter = new MemoryStorageAdapter();
        const s = await makeSession(adapter, [person('zhao', { faction: 'player' }), person('cao', { faction: 'player', fatherId: 'father' })]);
        s.setRandomSource(() => 0.5);
        await captureCao(s);
        await s.advanceSeason();
        const b = await reload(s, adapter);
        await b.advanceSeason();
        console.log(`  擒後換季存讀再換季：${stateOf(b)}`);
    } catch (e) {
        check(false, `舊行為：丟例外：${e instanceof Error ? e.message : String(e)}`);
    } finally {
        setV66Switch('cityTribute', null);
        setV66Switch('vacatePosts', null);
    }
}

async function main(): Promise<void> {
    const open = await scenarioCaptive(true);
    const shut = await scenarioCaptive(false);
    await scenarioOldBehavior();
    console.log(`開→${open}`);
    console.log(`關→${shut}`);
    if (failures.length) {
        console.log(`結果：${failures.length} 個檢查不通過`);
        process.exit(1);
    }
    console.log('結果：全部通過');
    process.exit(0);
}

main().catch((e) => {
    console.log(`例外：${e instanceof Error ? e.stack : String(e)}`);
    process.exit(1);
});
