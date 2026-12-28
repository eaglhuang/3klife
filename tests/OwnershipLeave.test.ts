// @spec-source → 武將離開（陣亡、離隊、退役、改當教官）後不再佔主事、縣令、出征支援、官職
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { TestSuite, assert } from './TestRunner';
import payrollConfig from '../assets/resources/data/season-payroll.provisional.json';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setMountState } from '../assets/scripts/core/systems/mount/MountStable';
import { Faction } from '../assets/scripts/core/config/Constants';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function gen(id: string, age: number): GeneralConfig {
    return {
        id, name: id, faction: 'player', gender: '男', age, hp: 900, str: 80, int: 60, lea: 70, pol: 50, cha: 50, luk: 40, ep: 70,
        maxLifespan: 90, vitality: 100, maxVitality: 100, fatherId: 'father', templateId: `${id}-1`,
    } as unknown as GeneralConfig;
}

/** 名冊兩人：zhao 是主將，cao 掛著太守、縣令、出征支援、官職 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function build(age = 30, store = new MemoryStorageAdapter()): any {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore([gen('zhao', 28), gen('cao', age)]));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(store));
    s.startNewGame(3);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = s as any;
    raw._leadGeneralId = 'zhao';
    assert.isTrue(s.assignGovernor('farming', 'cao').ok);
    assert.isTrue(s.setMagistrate('cao'));
    raw._sortieSupport = { strategistUid: 'cao', deputyUid: null };
    raw._officerAppointments = { city: { taishou: 'cao', wenxueyuan: 'zhao' } };
    return raw;
}

function assertVacated(s: ReturnType<typeof build>): void {
    assert.equals(0, s.governanceAssignments.length, '太守／主事已卸');
    assert.equals(null, s.magistrateUid, '縣令已卸');
    assert.equals(null, s.sortieSupport.strategistUid, '出征支援已清');
    assert.equals(undefined, s._officerAppointments.city.taishou, '官職已卸');
    assert.equals('zhao', s._officerAppointments.city.wenxueyuan, '別人的官職不動');
}

export function createOwnershipLeaveSuite(): TestSuite {
    const suite = new TestSuite('OwnershipLeave (離開的武將不佔位置)');

    suite.test('戰場陣亡：當場卸任，重開後也沒有', async () => {
        setV66Switch('vacatePosts', true);
        try {
            const store = new MemoryStorageAdapter();
            const s = build(30, store);
            await s.recordBattle(['cao'], 'enemy-win', { battleClaimId: 'b1', duelOutcomes: [{ loser: Faction.Player, loserGeneralId: 'cao', winnerGeneralId: 'x', killed: true }] });
            assertVacated(s);
            await s.save();
            const again = new GameSession(5);
            again.setRosterStore(new InMemoryRosterStore([]));
            again.setSaveService(new PlayerSaveService(store));
            await again.load();
            assert.equals(0, again.governanceAssignments.length);
            assert.equals(null, again.magistrateUid);
        } finally { setV66Switch('vacatePosts', null); }
    });

    suite.test('欠薪離隊：卸任', async () => {
        setV66Switch('vacatePosts', true);
        try {
            const s = build();
            s.setAutoSave(false);
            s._roster.replaceAll(s.roster.map((g: GeneralConfig) => ({ ...g, generalRank: 5 })));
            // 下野判定依季序固定擲骰：府庫空著逐季發薪，直到 cao 離隊
            for (let i = 0; i < 40 && s.roster.some((g: GeneralConfig) => g.id === 'cao'); i++) {
                s._economy = { treasury: { gold: 0, grain: 0 }, personalGold: {} };
                s._military = { ...s._military, food: 0 };
                await s.settleSeasonPayroll(payrollConfig as never);
                s._clock.advanceSeason();
            }
            assert.isFalse(s.roster.some((g: GeneralConfig) => g.id === 'cao'), '已離隊');
            assertVacated(s);
        } finally { setV66Switch('vacatePosts', null); }
    });

    suite.test('退役：卸任，且不能再任縣令、不在官職人選', async () => {
        setV66Switch('vacatePosts', true);
        try {
            const s = build(66);
            s.setAutoSave(false);
            await s.retireGeneral('cao');
            assertVacated(s);
            assert.isFalse(s.setMagistrate('cao'));
            assert.isFalse(s.officerPostGenerals().has('cao'));
        } finally { setV66Switch('vacatePosts', null); }
    });

    suite.test('改當教官：退出出征支援，只保留文學掾', async () => {
        const s = build();
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?powFour=1' };
        setPreviewUrlSwitches(true);
        try {
            s._officerAppointments = { city: { taishou: 'cao' }, other: { wenxueyuan: 'x' } };
            assert.isTrue(await s.makeLivingInstructor('cao'));
            assert.equals(null, s.sortieSupport.strategistUid);
            assert.equals(undefined, s._officerAppointments.city);
            s._officerAppointments = { city: { wenxueyuan: 'cao' } };
            s._dropTutorOffices();
            assert.equals('cao', s._officerAppointments.city.wenxueyuan);
        } finally { setPreviewUrlSwitches(false); host.location = old; }
    });

    suite.test('活教官退役：只剩教官卡，不再另列活教官', async () => {
        const s = build(66);
        s.setAutoSave(false);
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?powFour=1' };
        setPreviewUrlSwitches(true);
        try {
            assert.isTrue(await s.makeLivingInstructor('cao'));
            await s.retireGeneral('cao');
            assert.equals(0, s.livingInstructorCards().length);
            assert.isFalse(s.canBecomeLivingInstructor('cao'));
        } finally { setPreviewUrlSwitches(false); host.location = old; }
    });

    suite.test('開新局：上一局的活教官不帶過去，同一位武將不會被誤認成教官', () => {
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?powFour=1' };
        setPreviewUrlSwitches(true);
        try {
            const s = build();
            s._saveExtra = { ...s._saveExtra, livingInstructors: ['cao'] };
            assert.isTrue(s.isLivingInstructor('cao'), '換局前是活教官');
            s.startNewGame(9);
            assert.isFalse(s.isLivingInstructor('cao'), '換局後不是');
        } finally { setPreviewUrlSwitches(false); host.location = old; }
    });

    suite.test('主將離場：活教官不接任主將', async () => {
        const s = build();
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?powFour=1' };
        setPreviewUrlSwitches(true);
        try {
            assert.isTrue(await s.makeLivingInstructor('cao'));
            await s.recordBattle(['zhao'], 'enemy-win', { battleClaimId: 'b2', duelOutcomes: [{ loser: Faction.Player, loserGeneralId: 'zhao', winnerGeneralId: 'x', killed: true }] });
            assert.equals(null, s.leadGeneralId);
        } finally { setPreviewUrlSwitches(false); host.location = old; }
    });

    suite.test('退役：坐騎回馬廄，不能再配給他', async () => {
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?mount=1' };
        setPreviewUrlSwitches(true);
        try {
            const s = build(66);
            s.setAutoSave(false);
            const horse = s.mountState.list[0];
            setMountState({ list: [{ ...horse, h: 'cao' }] });
            assert.equals('cao', s.mountState.list[0].h, '先配給 cao');
            await s.retireGeneral('cao');
            const after = s.mountState.list.find((r: { id: string }) => r.id === horse.id);
            assert.isFalse(after.h === 'cao', '馬回馬廄');
            const again = await s.assignMountTo(horse.id, 'cao', true);
            assert.isFalse(!!again && again.ok);
        } finally { setPreviewUrlSwitches(false); host.location = old; }
    });

    return suite;
}
