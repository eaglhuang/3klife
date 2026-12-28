// @spec-source → 活教官接線（?powFour=1）：存讀來回、不能出征派遣、學府教官來源、名冊沒有的人清掉、開關關閉不生效
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import generals from '../assets/resources/data/generals.json';

type Host = { location?: { search?: string } };
async function flagged<T>(search: string, body: () => Promise<T>): Promise<T> {
    const host = globalThis as Host, old = host.location;
    host.location = { search };
    setPreviewUrlSwitches(true);
    try { return await body(); } finally { setPreviewUrlSwitches(false); host.location = old; }
}

async function openSession(store: MemoryStorageAdapter, fresh: boolean): Promise<GameSession> {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(store));
    if (fresh) await session.startNewGameWithStarters(20261105, generals as unknown as GeneralConfig[]);
    else await session.load();
    return session;
}

export function createLiveTutorSessionSuite(): TestSuite {
    const suite = new TestSuite('LiveTutorSession (活教官接線)');

    suite.test('改當教官→存讀回來；不能出征、不能派遣；出現在教官來源；名冊沒有的 id 清掉；關掉開關不生效', async () => {
        const store = new MemoryStorageAdapter();
        let id = '';
        await flagged('?powFour=1', async () => {
            const session = await openSession(store, true);
            const adult = (generals as unknown as GeneralConfig[]).find((g) => (g.age ?? 0) >= 20 && !session.roster.some((r) => r.id === g.id))!;
            id = adult.id;
            await session.addGenerals([{ ...adult }, { ...adult, id: 'kid', age: 16 }, { ...adult, id: 'noage', age: undefined }]);
            assert.isFalse(session.canBecomeLivingInstructor('kid'));
            assert.isFalse(session.canBecomeLivingInstructor('noage'), '年齡不明不行');
            assert.isTrue(await session.makeLivingInstructor(id));
            (session as unknown as { _saveExtra: { livingInstructors: string[] } })._saveExtra.livingInstructors.push('ghost');
            await session.save();

            const again = await openSession(store, false);
            assert.isTrue(again.isLivingInstructor(id) && again.roster.some((g) => g.id === id), '人留在名冊');
            assert.equals(id, ((again as unknown as { _saveExtra: { livingInstructors: string[] } })._saveExtra.livingInstructors).join());
            assert.isTrue(again.checkDeployable(id).reasons.includes('instructor'));
            assert.isFalse(again.getDeployableGenerals().some((g) => g.id === id));
            assert.isFalse(again.dispatchIdleGenerals(0).some((g) => g.id === id));
            assert.isTrue(again.missionGeneralFacts().some((f) => f.id === id && f.block.includes('mentor')));
            assert.equals(`tutor-${id}`, (again.livingInstructorCards().map((c) => c.uid)).join());
        });
        await flagged('', async () => {
            const off = await openSession(store, false);
            assert.isFalse(off.isLivingInstructor(id));
            assert.equals(0, off.livingInstructorCards().length);
            assert.isFalse(off.checkDeployable(id).reasons.includes('instructor'));
            assert.isFalse(await off.makeLivingInstructor(id));
            await off.save();
        });
        await flagged('?powFour=1', async () => {
            assert.isTrue((await openSession(store, false)).isLivingInstructor(id), '關著存一次，名單原樣保留');
        });
    });

    suite.test('沒用過活教官：存檔沒有這個欄位', async () => {
        const store = new MemoryStorageAdapter();
        await flagged('', async () => {
            const session = await openSession(store, true);
            await session.save();
            assert.isFalse(JSON.stringify((session as unknown as { _saveExtra: object })._saveExtra).includes('livingInstructors'));
        });
    });

    return suite;
}
