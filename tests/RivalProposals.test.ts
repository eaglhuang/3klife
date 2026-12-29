import { TestSuite, assert } from './TestRunner';
import { createRivalWorld, normalizeRivalWorld, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { resolveRivalPlayerEvents } from '../assets/scripts/core/systems/RivalPlayerEvents';
import { PROPOSAL_TUNING, formatRivalProposal, pendingRivalProposal, respondToRivalProposal } from '../assets/scripts/core/systems/RivalProposals';
import { RivalDiplomacyController } from '../assets/scripts/ui/core/RivalDiplomacyController';

/** 除了指定國家，其他國家都不符合提議條件（邦交 0、沒有黃金） */
function worldWith(id: string, patch: Partial<NationState>): RivalWorld {
    const world = createRivalWorld();
    return {
        nations: world.nations.map((n) => {
            const quiet = { ...n, relation: 0, resources: n.resources && { ...n.resources, gold: 0 } };
            return n.id === id ? { ...quiet, ...patch } : quiet;
        }),
    };
}

function nation(world: RivalWorld, id: string): NationState {
    return world.nations.find((n) => n.id === id) as NationState;
}

function richResources(world: RivalWorld, id: string) {
    return { ...(nation(world, id).resources as NonNullable<NationState['resources']>), gold: 5000 };
}

export function createRivalProposalsSuite(): TestSuite {
    const suite = new TestSuite('RivalProposals');

    suite.test('DIPLOMAT 邦交夠高且擲中時求盟，句子照規格', () => {
        const result = resolveRivalPlayerEvents(worldWith('shu', { relation: 50 }), 1, { troops: 1000, food: 5000 }, () => 0);
        assert.equals('ALLIANCE', nation(result.world, 'shu').proposal?.kind);
        assert.isTrue(result.notices[0].startsWith('蜀 派遣使者求盟：『'));
        assert.isTrue(result.notices[0].includes('接受 / 拒絕？'));
    });

    suite.test('商隊已砍：他國金多、玩家糧足也不提交易', () => {
        const base = worldWith('wu', {});
        const world = worldWith('wu', { relation: 10, resources: richResources(base, 'wu') });
        const result = resolveRivalPlayerEvents(world, 1, { troops: 1000, food: 1000 }, () => 0.99);
        assert.isTrue(nation(result.world, 'wu').proposal === undefined);
        assert.equals('', result.notices.join());
    });

    suite.test('交易回合也佔一季名額但不出提議；冷卻中不再提', () => {
        const base = worldWith('wu', {});
        const twoRich = {
            nations: base.nations.map((n) => (n.id === 'wu' || n.id === 'wei'
                ? { ...n, relation: 10, resources: richResources(base, n.id) }
                : n)),
        };
        const first = resolveRivalPlayerEvents(twoRich, 1, { troops: 1000, food: 1000 }, () => 0.99);
        assert.equals(0, first.world.nations.filter((n) => n.proposal).length);
        assert.equals(0, first.notices.length);
        const blocked = {
            nations: twoRich.nations.map((n) => ({ ...n, proposalBlockedUntil: 5 })),
        };
        assert.equals(0, resolveRivalPlayerEvents(blocked, 4, { troops: 1000, food: 1000 }, () => 0.99).notices.length);
        assert.equals(0, resolveRivalPlayerEvents(blocked, 5, { troops: 1000, food: 1000 }, () => 0.99).notices.length);
    });

    suite.test('開戰或滅亡時取消提議', () => {
        const atWar = worldWith('shu', { atWar: true, proposal: { kind: 'ALLIANCE' } });
        assert.isTrue(nation(resolveRivalPlayerEvents(atWar, 1, { troops: 1000, food: 5000 }, () => 0.99).world, 'shu').proposal === undefined);
        const fallen = worldWith('shu', { territories: 0, proposal: { kind: 'ALLIANCE' } });
        assert.isTrue(nation(resolveRivalPlayerEvents(fallen, 1, { troops: 1000, food: 5000 }, () => 0.99).world, 'shu').proposal === undefined);
    });

    suite.test('接受求盟：結盟、邦交 +30、進入冷卻', () => {
        const world = worldWith('shu', { relation: 40, proposal: { kind: 'ALLIANCE' } });
        const result = respondToRivalProposal(world, 'shu', true, 0, 3);
        assert.isTrue(result.ok);
        assert.isTrue(nation(result.world, 'shu').allied);
        assert.equals(70, nation(result.world, 'shu').relation);
        assert.equals(3 + PROPOSAL_TUNING.cooldownSeasons, nation(result.world, 'shu').proposalBlockedUntil);
        assert.isTrue(pendingRivalProposal(result.world) === null);
    });

    suite.test('拒絕求盟：不結盟、邦交不變', () => {
        const result = respondToRivalProposal(worldWith('shu', { relation: 40, proposal: { kind: 'ALLIANCE' } }), 'shu', false, 0, 3);
        assert.isFalse(nation(result.world, 'shu').allied);
        assert.equals(40, nation(result.world, 'shu').relation);
    });

    suite.test('沒有提議時回覆失敗', () => {
        assert.isFalse(respondToRivalProposal(worldWith('wu', {}), 'wu', true, 700, 1).ok);
    });

    suite.test('提議與冷卻可存讀檔，壞資料被丟棄', () => {
        const world = worldWith('wu', { proposal: { kind: 'ALLIANCE' }, proposalBlockedUntil: 9 });
        const loaded = normalizeRivalWorld(JSON.parse(JSON.stringify(world)));
        assert.equals('ALLIANCE', nation(loaded, 'wu').proposal?.kind);
        assert.equals(9, nation(loaded, 'wu').proposalBlockedUntil);
        const broken = JSON.parse(JSON.stringify(world));
        broken.nations.find((n: NationState) => n.id === 'wu').proposal = { kind: 'BOGUS' };
        assert.isTrue(nation(normalizeRivalWorld(broken), 'wu').proposal === undefined);
    });

    suite.test('舊存檔的未回覆商隊提議讀檔後丟掉：無待回覆、無紅點', () => {
        const old = JSON.parse(JSON.stringify(worldWith('wu', { relation: 10 })));
        old.nations.find((n: NationState) => n.id === 'wu').proposal = { kind: 'TRADE', giveGold: 300, askFood: 600 };
        const loaded = normalizeRivalWorld(old);
        assert.isTrue(nation(loaded, 'wu').proposal === undefined);
        assert.isTrue(pendingRivalProposal(loaded) === null);
    });

    suite.test('沒有外交台詞的君主省略台詞段', () => {
        assert.equals('呂布軍 派遣使者求盟。接受 / 拒絕？', formatRivalProposal('lvbu', { kind: 'ALLIANCE' }));
    });

    suite.test('外交畫面：有提議才顯示按鈕，回覆後收起', async () => {
        let world = worldWith('wu', { relation: 10, proposal: { kind: 'ALLIANCE' } });
        const controller = new RivalDiplomacyController({
            world: () => world,
            setWorld: async (next) => { world = next; },
            squad: () => [],
            gold: () => 0,
            spendGold: () => true,
            grantGold: () => undefined,
            random: () => 0,
            respondProposal: async (nationId, accept) => {
                const result = respondToRivalProposal(world, nationId, accept, 700, 1);
                world = result.world;
                return result;
            },
        });
        const before = controller.getFlowView();
        assert.isTrue(before.actives.proposalGroup);
        assert.equals('接受', before.texts.btnProposalAcceptLabel);
        assert.isTrue(before.texts.proposalLabel.startsWith('吳 派遣使者求盟'));
        await controller.respondProposal(false);
        const after = controller.getFlowView();
        assert.isFalse(after.actives.proposalGroup);
        assert.equals('已婉拒 吳 的求盟', after.texts.resultLabel);
    });

    return suite;
}
