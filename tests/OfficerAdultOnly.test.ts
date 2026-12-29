/**
 * OfficerAdultOnly — 官職任命只給 18 歲起（含 18）的武將（?cityTribute=1）
 *
 * 鎖住：未滿 18 或年齡不明不能任命（回明確原因）；全部自動任命不派他們；
 * 他們原來的官職留在存檔（不刪存檔資料），但在任判定不算他們；
 * 旗標關閉時任命與拿下都回失敗原因、不落檔。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { OFFICER_UNAVAILABLE, OFFICER_CLOSED_REASON } from '../assets/scripts/core/systems/OfficerAppointModel';
import generalsJson from '../assets/resources/data/generals.json';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { assert, TestSuite } from './TestRunner';

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); }
}

async function sessionWithCities(n: number): Promise<GameSession> {
    const session = new GameSession();
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    await session.advanceSeason();
    const save = (session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown } })._worldSave;
    const ids = Object.keys(save.worldCities);
    ids.forEach((id, i) => { save.worldCities[id].ownerId = i < n ? 'player' : 'wei'; });
    save.worldWars = [];
    return session;
}

/** 名冊武將：原始資料複製一份，年齡照指定（undefined ＝ 年齡不明） */
function rosterOf(ids: readonly string[], ages: Record<string, number | undefined>): InMemoryRosterStore {
    const base = generalsJson as unknown as GeneralConfig[];
    return new InMemoryRosterStore(ids.map((id) => {
        const g = base.find((x) => x.id === id)!;
        const copy: Record<string, unknown> = { ...g, faction: 'player' };
        if (id in ages) copy.age = ages[id]; else copy.age = g.age;
        if (ages[id] === undefined && id in ages) delete copy.age;
        return copy as unknown as GeneralConfig;
    }));
}

function flatAppointed(table: Record<string, Record<string, string>>): string[] {
    const out: string[] = [];
    for (const c of Object.keys(table)) for (const p of Object.keys(table[c])) out.push(table[c][p]);
    return out;
}

export function createOfficerAdultOnlySuite(): TestSuite {
    const suite = new TestSuite('官職任命只給成年人（18 歲起）');

    suite.test('未滿 18 歲不能任命：回「未滿 18 歲」原因，表內沒有他', () => withFlag(true, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(rosterOf(['zhang-fei', 'guan-yu'], { 'zhang-fei': 17 }));
        const [a] = s.officerPostCities().map((c) => c.cityId);
        const r = s.cityScreen!.setOfficerAppointment(a, 'taishou', 'zhang-fei');
        assert.isFalse(r.ok, '17 歲不能任命');
        assert.equals(OFFICER_UNAVAILABLE.underage, (r as { reason: string }).reason);
        assert.equals(undefined, s.officerAppointments[a]?.taishou, '表內沒有他');
    }));

    suite.test('18 歲（含 18）可以任命', () => withFlag(true, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(rosterOf(['zhang-fei'], { 'zhang-fei': 18 }));
        const [a] = s.officerPostCities().map((c) => c.cityId);
        assert.isTrue(s.cityScreen!.setOfficerAppointment(a, 'taishou', 'zhang-fei').ok, '18 歲可任');
        assert.equals('zhang-fei', s.officerAppointments[a].taishou);
    }));

    suite.test('年齡不明不能任命：回「年齡不明」原因', () => withFlag(true, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(rosterOf(['zhang-fei'], { 'zhang-fei': undefined }));
        const [a] = s.officerPostCities().map((c) => c.cityId);
        const r = s.cityScreen!.setOfficerAppointment(a, 'taishou', 'zhang-fei');
        assert.isFalse(r.ok, '年齡不明不可任');
        assert.equals(OFFICER_UNAVAILABLE.ageUnknown, (r as { reason: string }).reason);
    }));

    suite.test('全部自動任命不派未滿 18 與年齡不明的人', () => withFlag(true, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(rosterOf(['zhang-fei', 'guan-yu', 'liu-bei'], { 'zhang-fei': 17, 'guan-yu': undefined, 'liu-bei': 30 }));
        s.autoAppointOfficersRealm();
        const picked = flatAppointed(s.officerAppointments);
        assert.isFalse(picked.indexOf('zhang-fei') >= 0, '17 歲不派');
        assert.isFalse(picked.indexOf('guan-yu') >= 0, '年齡不明不派');
    }));

    suite.test('存檔保留：未滿 18 的舊任命不刪（存檔欄位照寫），在任表不算他，自動任命也不覆蓋那一格', () => withFlag(true, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(rosterOf(['zhang-fei', 'guan-yu'], { 'zhang-fei': 17 }));
        const [a] = s.officerPostCities().map((c) => c.cityId);
        const internal = s as unknown as { _officerAppointments: Record<string, Record<string, string>>; saveExtraForSnapshot: () => { cityExtra?: Record<string, { appointments?: Record<string, string> }> } };
        internal._officerAppointments = { [a]: { taishou: 'zhang-fei' } };
        assert.equals(undefined, s.officerAppointments[a]?.taishou, '在任判定不算他');
        s.autoAppointOfficersRealm();
        assert.equals('zhang-fei', internal._officerAppointments[a]?.taishou, '舊任命仍在記憶體表（不刪）');
        assert.equals('zhang-fei', internal.saveExtraForSnapshot().cityExtra?.[a]?.appointments?.taishou, '存檔欄位照寫');
    }));

    suite.test('旗標關閉：任命與拿下都回失敗原因、不落檔', () => withFlag(false, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(rosterOf(['zhang-fei'], { 'zhang-fei': 30 }));
        const [a] = s.officerPostCities().map((c) => c.cityId);
        const api = s.cityScreen!;
        const r = api.setOfficerAppointment(a, 'taishou', 'zhang-fei');
        assert.isFalse(r.ok, '旗標關不能任命');
        assert.equals(OFFICER_CLOSED_REASON, (r as { reason: string }).reason);
        assert.equals(undefined, s.officerAppointments[a]?.taishou, '沒有落檔');
        const off = api.setOfficerAppointment(a, 'taishou', null);
        assert.isFalse(off.ok, '旗標關拿下也回失敗');
    }));

    return suite;
}
