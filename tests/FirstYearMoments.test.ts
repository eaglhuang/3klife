// @spec-source → D 的第一年 16 步表：春-4、秋-2、冬-1
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    claimFirstYearMoment, dueFirstYearMoments, FIRST_YEAR_MOMENTS, isFirstYearYearEndCardDue, type FirstYearMomentPorts,
} from '../assets/scripts/ui/core/FirstYearMoments';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';

const year = getYear1GoalTable().year;
const facts = (season: number, done: string[] = [], rework = true, y = year) => ({ rework, year: y, season, completedGoals: done });
const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

/** 假的 reward.claim：同一 grantKey 第二次回 replayed */
const ports = (log: string[], fail = false): FirstYearMomentPorts => {
    const granted = new Set<string>();
    return {
        api: {
            cmd: (async (_name: string, args: { grantKey: string; bundleId: string }) => {
                if (fail) throw new Error('offline');
                const replayed = granted.has(args.grantKey);
                granted.add(args.grantKey);
                return { ok: true, result: { replayed, plan: [] } };
            }) as never,
        },
        creditFame: (n) => { log.push(`fame${n}`); return n; },
        excludeFromYearSilverIncome: (n) => log.push(`silver${n}`),
        save: async () => { log.push('save'); },
    };
};

export function createFirstYearMomentsSuite(): TestSuite {
    const suite = new TestSuite('FirstYearMoments（第一年稱號、守城獎勵、歲末盤點）');

    suite.test('時機：春天過完、打贏黃巾、冬天換季前；一般流程與第二年都沒有', () => {
        assert.equals('', dueFirstYearMoments(facts(1)).join());
        assert.equals('spring', dueFirstYearMoments(facts(2)).join());
        assert.equals('spring,turban', dueFirstYearMoments(facts(3, ['y1_first_battle'])).join());
        assert.equals('turban', dueFirstYearMoments(facts(4, ['y1_first_battle'])).join());
        assert.isTrue(isFirstYearYearEndCardDue(facts(4)) && !isFirstYearYearEndCardDue(facts(3)));
        assert.equals('', dueFirstYearMoments(facts(3, ['y1_first_battle'], false)).join());
        assert.equals('', dueFirstYearMoments(facts(2, [], true, year + 1)).join());
        assert.isTrue(!isFirstYearYearEndCardDue(facts(4, [], false)));
    });

    suite.test('關遊戲也不半套：任何一筆寫檔都不會有「賞賜已領、年收入還沒扣回」', async () => {
        const writes: string[] = [];
        let granted = false, income = 100, held = 0, dirty = false;
        const persist = (): void => { if (held) { dirty = true; return; } writes.push(`${granted}:${income}`); };
        await claimFirstYearMoment({
            api: { cmd: (async () => { granted = true; income += FIRST_YEAR_MOMENTS.yearEnd.silver; persist(); return { ok: true, result: { replayed: false, plan: [] } }; }) as never },
            creditFame: (n) => n,
            excludeFromYearSilverIncome: (n) => { income -= n; },
            save: async () => persist(),
            holdActionSaves: () => { held += 1; return async () => { held -= 1; if (dirty) { dirty = false; persist(); } }; },
        }, 'yearEnd');
        assert.isTrue(writes.length > 0 && writes.every((w) => w === 'true:100'), writes.join());
    });

    suite.test('只領一次：名聲、不計年收入、存檔都只做一次；失敗下次再試', async () => {
        const log: string[] = [];
        const p = ports(log);
        assert.isTrue(await claimFirstYearMoment(p, 'turban'));
        assert.isFalse(await claimFirstYearMoment(p, 'turban'));
        // 第二次先加後退，淨值不變
        assert.equals('fame20,silver25,save,fame20,fame-20', log.join());
        const failed: string[] = [];
        assert.isFalse(await claimFirstYearMoment(ports(failed, true), 'turban'));
        assert.equals('fame20,fame-20', failed.join());
    });

    suite.test('套件金額與程式一致，只收這個來源', () => {
        const config = JSON.parse(read('assets/resources/data/reward-config.json')) as { bundles: { id: string; effects: { amount: number }[]; sources: string[] }[] };
        for (const moment of Object.values(FIRST_YEAR_MOMENTS)) {
            const bundle = config.bundles.find((b) => b.id === moment.bundleId)!;
            assert.equals(moment.silver, bundle.effects[0].amount);
            assert.equals('firstYearMoment', bundle.sources.join());
        }
    });

    suite.test('走真的 reward.claim：銀兩入帳一次，重領不加', async () => {
        const data = (name: string) => JSON.parse(read(`assets/resources/data/${name}.json`));
        services().initialize();
        const session = services().session;
        session.setRosterStore(new InMemoryRosterStore());
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        session.setGeneralTemplates(data('generals'));
        session.configureFamily(data('family-config'));
        await session.startNewGameWithStarters(5, data('generals'));
        const local = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
        local.setWallet(new SilverRoutedWallet({ spend: async () => false, grant: async () => undefined, getBalance: () => 0 } as never, session.silverLedger));
        local.setItemAuthority(session.itemAuthority());
        local.setRewardAuthority(session.rewardAuthority());
        local.setRewardConfig(normalizeRewardConfig(data('reward-config')) as never);
        const real: FirstYearMomentPorts = { api: local.api, creditFame: (n) => session.creditFame(n), excludeFromYearSilverIncome: () => undefined, save: async () => undefined };
        const before = session.silverLedger.silverBalance();
        const fame = session.fame;
        for (const id of ['spring', 'turban', 'yearEnd'] as const) assert.isTrue(await claimFirstYearMoment(real, id), id);
        for (const id of ['spring', 'turban', 'yearEnd'] as const) assert.isFalse(await claimFirstYearMoment(real, id), id);
        assert.equals(before + 20 + 25 + 70, session.silverLedger.silverBalance());
        assert.equals(fame + 20, session.fame);
    });

    suite.test('大廳接線：回大廳補演、冬天換季前先演', () => {
        const scene = read('assets/scripts/ui/scenes/LobbyScene.ts');
        assert.contains(scene, 'void playDueFirstYearMoments(this.node);');
        const advance = scene.slice(scene.indexOf('第一年改造流程的冬天'));
        const card = advance.indexOf('await playFirstYearYearEndCard(this.node)');
        assert.isTrue(card >= 0 && card < advance.indexOf('if (this._isYearEndDefenseDue()) {'));
    });

    return suite;
}
