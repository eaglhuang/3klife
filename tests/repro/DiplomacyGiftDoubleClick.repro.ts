/**
 * 【現況重現，部分會紅】外交「送禮」「同意商隊」很快按兩下（間隔超過 300ms）。
 *
 * 同一次存檔中的第二下被 DiplomacyPage._busy 擋住（綠）；存完之後的第二下沒有確認，直接再成交（紅，乙類）。
 *
 * 真的：DiplomacyPage 的 _act／_run、diplomacyHostOf、GameSession、PlayerSaveService、TapGuard。
 * 假的：畫面外殼（不畫節點）、黃金錢包、儲存後端（setTimeout 模擬 IndexedDB）、TapGuard 的時鐘。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

class SlowStorage extends MemoryStorageAdapter {
    async set<T>(key: string, value: T): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 2));
        await super.set(key, value);
    }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

function rig() {
    const { DiplomacyPage } = require('../../assets/scripts/ui/coreux/DiplomacyPage');
    const { diplomacyHostOf } = require('../../assets/scripts/ui/scenes/lobby/LobbyRivalModel');
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new SlowStorage()));
    (session as any)._military = { ...session.military, food: 5000 };
    let gold = 10000;
    const host = diplomacyHostOf({
        node: {} as any, session: () => session, lookup: undefined as any, bringToFront: () => undefined,
        nameOf: () => undefined, gold: () => gold, spendGold: (n: number) => (gold >= n ? ((gold -= n), true) : false),
        grantGold: (n: number) => { gold += n; }, random: () => 0.99, openDomestic: () => undefined, refresh: () => undefined,
    }, () => undefined);
    const page: any = Object.create(DiplomacyPage.prototype);
    Object.assign(page, {
        _host: host, _busy: false, _selected: '', _wanted: null, _note: '', _allied: null, _envoyLater: false,
        _t: (key: string) => key, _drag: { dragged: false }, _page: { render: () => undefined, hide: () => undefined },
        node: { active: true },
    });
    return { session, page, gold: () => gold };
}

function giftRig() {
    const r = rig();
    const nation = r.session.rivals.nations.find((n) => n.relation > -80 && n.relation < 30 && !n.atWar)!;
    r.page._selected = nation.id;
    return { ...r, relation: () => r.session.rivals.nations.find((n) => n.id === nation.id)!.relation };
}

export function createDiplomacyGiftDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('重現：外交連按兩次');

    suite.test('TapGuard：同一鈕 100ms 第二下擋掉，400ms 第二下放行', () => {
        let now = 1000;
        const guard = new TapGuard({ now: () => now });
        const node = { name: 'main', activeInHierarchy: true, isValid: true };
        assert.equals(true, guard.accept(node));
        now = 1100;
        assert.equals(false, guard.accept(node));
        now = 1400;
        assert.equals(true, guard.accept(node));
    });

    suite.test('對照組 送禮按一次：扣 1000 金，邦交 +15', async () => {
        const r = giftRig();
        const [g, rel] = [r.gold(), r.relation()];
        r.page._act('main:gift');
        await settle();
        console.log(`    按一次 扣金=${g - r.gold()} 邦交+${r.relation() - rel}`);
        assert.equals(1000, g - r.gold());
    });

    suite.test('對照組 存檔中連按：第二下被 _busy 擋住', async () => {
        const r = giftRig();
        const g = r.gold();
        r.page._act('main:gift');
        r.page._act('main:gift');
        await settle();
        console.log(`    存檔中連按 扣金=${g - r.gold()}`);
        assert.equals(1000, g - r.gold());
    });

    suite.test('存完後立刻再按：沒有確認就再扣一次（乙）', async () => {
        const r = giftRig();
        const [g, rel] = [r.gold(), r.relation()];
        r.page._act('main:gift');
        await settle();
        r.page._act('main:gift');
        await settle();
        console.log(`    按兩次 扣金=${g - r.gold()} 邦交+${r.relation() - rel}`);
        assert.equals(1000, g - r.gold());
    });

    suite.test('兩國同時有商隊：同一位置「同意」連按兩下，成交兩筆（乙）', async () => {
        const r = rig();
        const world = r.session.rivals;
        const proposal = { kind: 'TRADE' as const, giveGold: 300, askFood: 600 };
        await r.session.setRivals({ nations: world.nations.map((n, i) => (i < 2 ? { ...n, atWar: false, proposal } : n)) });
        const [g, f] = [r.gold(), r.session.military.food];
        r.page._act('yes');
        await settle();
        r.page._act('yes');
        await settle();
        console.log(`    按兩次 付糧=${f - r.session.military.food} 收金=${r.gold() - g}`);
        assert.equals(600, f - r.session.military.food);
    });

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createDiplomacyGiftDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
