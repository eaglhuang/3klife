/** 「先存銀兩、後記已領」類半套：任何一筆寫檔，銀兩和已領記號都要同進同出。 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { LifeWorkDesk } from '../assets/scripts/core/life/work/LifeWorkDesk';
import { LifePurse } from '../assets/scripts/core/life/work/LifePurse';
import { holdSavesOnRewardCommands } from '../assets/scripts/core/systems/SavesHeld';

const fs = require('fs') as typeof import('fs');
const read = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };

async function rig() {
    const storage = new MemoryStorageAdapter();
    const store = new PlayerSaveService(storage);
    const written: any[] = [];
    const disk = { broken: false };
    const save = store.save.bind(store);
    store.save = async (snapshot, rev) => {
        if (disk.broken) throw new Error('disk full');
        written.push(JSON.parse(JSON.stringify(snapshot)));
        return save(snapshot, rev);
    };
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new ApiSaveGateway(bundle.api, store));
    session.setAutoSave(false);
    session.configureFamily(read('assets/resources/data/family-config.json'));
    bundle.setWallet(new SilverRoutedWallet(null, session.silverLedger));
    bundle.setRewardAuthority(session.rewardAuthority());
    const raw = read('assets/resources/data/reward-config.json');
    raw.bundles.push({
        id: 'test_silver', kind: 'reward', sources: [], presentation: { type: 'instant', args: {}, skippable: true },
        effects: [{ kind: 'currency', id: 'silver', amount: 50 }],
    });
    bundle.setRewardConfig(normalizeRewardConfig(raw));
    holdSavesOnRewardCommands(bundle.api, () => session);
    session.setAutoSave(true);
    await session.save();
    written.length = 0;
    const silver = () => session.silverLedger.silverBalance();
    const claim = (key: string) => bundle.api.cmd<any>('reward.claim', { bundleId: 'test_silver', grantKey: key, source: { kind: 'test' } });
    return { session, written, disk, silver, claim };
}

const granted = (s: any, key: string): boolean => JSON.stringify(s.rewardMeta ?? {}).includes(`"${key}"`);

export function createRewardSaveAtomicSuite(): TestSuite {
    const suite = new TestSuite('RewardSaveAtomic');

    suite.test('reward.claim：每一筆寫檔的銀兩和發放紀錄同進同出', async () => {
        const r = await rig();
        const before = r.silver();
        for (const res of await Promise.all([r.claim('k1'), r.claim('k2')])) assert.isTrue(res.ok, JSON.stringify(res));
        await settle();
        assert.isTrue(r.silver() === before + 100, '沒入帳');
        assert.isTrue(r.written.length > 0, '沒寫檔');
        for (const s of r.written) {
            const n = ['k1', 'k2'].filter((k) => granted(s, k)).length;
            assert.equals(before + 50 * n, s.familyState.silver);
        }
        assert.equals(before + 100, r.written[r.written.length - 1].familyState.silver);
    });

    suite.test('寫檔失敗：不留「有紀錄沒給錢」，之後存成功兩者一起在', async () => {
        const r = await rig();
        const before = r.silver();
        r.disk.broken = true;
        await r.claim('k1');
        await settle();
        assert.equals(0, r.written.length);
        r.disk.broken = false;
        await r.session.save();
        const last = r.written[r.written.length - 1];
        assert.isTrue(granted(last, 'k1'));
        assert.equals(before + 50, last.familyState.silver);
    });

    suite.test('行會雜差：工錢和季次數同一筆寫檔；寫檔失敗也不半套', async () => {
        for (const broken of [false, true]) {
            const r = await rig();
            const before = r.silver();
            const desk = new LifeWorkDesk({
                purse: new LifePurse({ read: () => r.session.economySlice, commit: (next) => r.session.commitEconomySlice(next) }),
                rng: () => 0.5,
                isBusy: () => false,
                quota: () => r.session.lifeWorkQuota,
                commit: (g, sk, exp, q) => r.session.commitLifeWork(g, sk, exp, q),
                errand: { silver: () => 15, pay: (n) => { r.session.silverLedger.creditSilver(n); return true; } },
                hold: () => r.session.holdActionSaves(),
            });
            r.disk.broken = broken;
            const out = desk.work({ venueId: 'mkt_guild', worker: { generalId: 'zhang-fei', levelOf: () => 1 }, seasonKey: '1-1', energy: 'fine' } as never);
            assert.isTrue(out.ok, JSON.stringify(out));
            await settle();
            if (broken) { r.disk.broken = false; await r.session.save(); }
            assert.isTrue(r.written.length > 0, '沒寫檔');
            for (const s of r.written) {
                assert.equals(before + 15, s.familyState.silver);
                assert.isTrue(JSON.stringify(s.lifeSkills ?? {}).includes('__workQuota'), '銀兩落盤了、次數沒有');
            }
        }
    });

    suite.test('接線：遊戲的 api 與打工台都有包', () => {
        assert.isTrue(fs.readFileSync('assets/scripts/core/managers/ServiceLoader.ts', 'utf8').includes('holdSavesOnRewardCommands(this.localApi.api, () => this.session);'));
        assert.isTrue(fs.readFileSync('assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8').includes('hold: () => services().session.holdActionSaves(),'));
    });

    return suite;
}
