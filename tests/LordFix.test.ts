/**
 * 諸侯來訪寫回修正候選：不重套換季已生效的；事件對玩家的效果仍要套；寫不進去的不顯示。
 */
import { assert, TestSuite } from './TestRunner';
import { LordInteractionController, type LordInteractionEvent } from '../assets/scripts/ui/core/LordInteractionController';
import { lordExtraWrites, lordFixMode } from '../assets/scripts/ui/core/LordFixRules';
import { applyNationEffectToWorld, applyPlayerDeltaTo } from '../assets/scripts/ui/core/LordInteractionResources';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';

const tr = (_k: string, zhTW: string, ...args: string[]) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), zhTW);
const event: LordInteractionEvent = {
    id: 'e', season: 5, kind: 'war', actorFactionId: 'wu', headlineKey: 'h', involvesPlayer: true,
    effects: [{ factionId: 'wu', stat: 'relation', delta: -1 }, { factionId: 'player', stat: 'morale', delta: -1 }],
    playerChoices: [{ id: 'fight', labelKey: 'x', effects: [
        { factionId: 'wu', stat: 'relation', delta: -9 }, { factionId: 'wu', stat: 'morale', delta: -3 },
        { factionId: 'player', stat: 'troops', delta: -150 },
    ] }],
};
const run = (mode?: 'write' | 'hide') => new LordInteractionController({}, () => '孫權', null, mode ? { mode, tr } : undefined);
const choose = (mode?: 'write' | 'hide') => { const c = run(mode); c.enqueue([event]); return c.choose('fight')!; };

export function createLordFixSuite(): TestSuite {
    const suite = new TestSuite('LordFix（諸侯來訪寫回修正候選）');

    suite.test('預設關：行為與現行相同', () => {
        assert.isTrue(lordFixMode(false, '?lordFix=write') === undefined && lordFixMode(true, '') === undefined);
        assert.equals('hide', lordFixMode(true, '?lordFix=hide'));
        assert.equals('-1,-9,-3', choose().nationDelta.map((e) => e.delta).join());
    });

    suite.test('預設與 hide：玩家兵力、名望、民心不寫入；write 才寫', () => {
        const total = (mode?: 'write' | 'hide'): string => {
            const got: string[] = [];
            const session = {
                creditCityTroops: (d: number) => got.push(`troops${d}`), creditFame: (d: number) => got.push(`fame${d}`), adjustCityMorale: (d: number) => got.push(`morale${d}`),
            };
            applyPlayerDeltaTo({ troops: -150, fame: 2, morale: -1 }, {
                goldOwned: () => 0, grantGold: () => undefined, spendGold: () => undefined, adjustFood: () => undefined, ...lordExtraWrites(mode, session),
            });
            return got.join();
        };
        assert.equals('', total());
        assert.equals('', total('hide'));
        assert.equals('troops-150,fame2,morale-1', total('write'));
    });

    suite.test('邊境挑釁：-10 換季後 -11，按完只加選項的 -9 → -20', () => {
        let world = createRivalWorld();
        world = { ...world, nations: world.nations.map((n) => (n.id === 'wu' ? { ...n, relation: -11 } : n)) };
        for (const e of choose('write').nationDelta) world = applyNationEffectToWorld(world, e.factionId, e.stat, e.delta);
        assert.equals(-20, world.nations.find((n) => n.id === 'wu')!.relation);
    });

    suite.test('事件本身對玩家的效果仍要套；寫不進去的不寫也不顯示', () => {
        const write = choose('write');
        assert.equals('{"morale":-1,"troops":-150}', JSON.stringify(write.playerDelta));
        assert.equals('與孫權關係 −9|民心 −1|兵力 −150|換季時已生效：與孫權關係 −1'.split('|').sort().join(), write.lines.map((l) => l.text).sort().join());
        const hide = choose('hide');
        assert.equals('{}', JSON.stringify(hide.playerDelta));
        assert.equals('與孫權關係 −9,換季時已生效：與孫權關係 −1', hide.lines.map((l) => l.text).join());
    });
    return suite;
}
