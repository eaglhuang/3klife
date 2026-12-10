/**
 * LordWarChoices.test.ts — 宣戰事件（kind war、對象為玩家）三個選項：
 * 求和送禮（扣錢＋加關係）、迎戰（不動玩家資源）、請盟友（找關係最好且非宣戰方的一國加關係，不扣糧草）。
 */
import { assert, TestSuite } from './TestRunner';
import type { LordInteractionEvent } from '../assets/scripts/ui/core/LordInteractionController';
import { isWarOnPlayer, resolveWarChoices } from '../assets/scripts/ui/core/LordWarChoices';
import { LordInteractionFlow, toLordInteractionEvent } from '../assets/scripts/ui/core/LordInteractionFlow';
import type { WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';

const rules = { allyRelationGain: 10 };

function warEvent(): LordInteractionEvent {
    return {
        id: 'ws-4-1-war_declare_formal', season: 4, kind: 'war', actorFactionId: 'wei', targetFactionId: 'player',
        headlineKey: 'k', involvesPlayer: true,
        effects: [{ factionId: 'wei', stat: 'relation', delta: -25 }],
        playerChoices: [
            { id: 'appease', labelKey: 'a', effects: [{ factionId: 'player', stat: 'gold', delta: -200 }, { factionId: 'wei', stat: 'relation', delta: 15 }] },
            { id: 'fight', labelKey: 'f', effects: [{ factionId: 'player', stat: 'troops', delta: -150 }, { factionId: 'wei', stat: 'relation', delta: -10 }] },
            { id: 'ally', labelKey: 'l', effects: [{ factionId: 'player', stat: 'food', delta: -150 }, { factionId: 'wei', stat: 'relation', delta: -5 }, { factionId: 'wei', stat: 'morale', delta: -3 }] },
        ],
    };
}

export function createLordWarChoicesSuite(): TestSuite {
    const suite = new TestSuite('LordWarChoices (宣戰三選項)');

    suite.test('只有對玩家的宣戰才覆寫；其他事件不動', () => {
        assert.isTrue(isWarOnPlayer(warEvent()));
        const notWar = { ...warEvent(), kind: 'trade' as const };
        assert.equals(notWar, resolveWarChoices(notWar, () => 'shu', rules));
        const warOnOther = { ...warEvent(), targetFactionId: 'wu' };
        assert.equals(warOnOther, resolveWarChoices(warOnOther, () => 'shu', rules));
    });

    suite.test('請盟友：找關係最好的一國加邦交，不扣糧草、不扣士氣', () => {
        const out = resolveWarChoices(warEvent(), (exclude) => { assert.equals('wei', exclude); return 'shu'; }, rules);
        const ally = out.playerChoices?.find((c) => c.id === 'ally');
        assert.equals(1, ally?.effects.length ?? -1);
        assert.equals('shu', ally?.effects[0].factionId ?? '');
        assert.equals('relation', ally?.effects[0].stat ?? '');
        assert.equals(10, ally?.effects[0].delta ?? 0);
    });

    suite.test('請盟友：沒有可結盟國時此選項無效果', () => {
        const out = resolveWarChoices(warEvent(), () => null, rules);
        assert.equals(0, out.playerChoices?.find((c) => c.id === 'ally')?.effects.length ?? -1);
    });

    suite.test('求和送禮與迎戰保留天下層效果（扣錢＋加關係；迎戰不動金錢糧草）', () => {
        const out = resolveWarChoices(warEvent(), () => 'shu', rules);
        const appease = out.playerChoices?.find((c) => c.id === 'appease');
        assert.equals(-200, appease?.effects[0].delta ?? 0);
        assert.equals(15, appease?.effects[1].delta ?? 0);
        const fight = out.playerChoices?.find((c) => c.id === 'fight');
        assert.equals(-10, fight?.effects[1].delta ?? 0);
    });

    suite.test('流程：宣戰彈出三個選項，依序套用求和送禮、迎戰、請盟友的效果', () => {
        const picks: Record<string, { gold: number; food: number; relationDeltas: string[] }> = {};
        const run = (choice: string): { gold: number; food: number; relationDeltas: string[] } => {
            let handler: ((id: string) => void) | null = null;
            let gold = 0;
            let food = 0;
            const relationDeltas: string[] = [];
            const flow = new LordInteractionFlow({
                table: { player: { gold: 0, food: 0 } },
                nameOf: (id) => id,
                profileOf: (id) => ({ factionId: id, surname: id, displayName: id, factionColor: '#000', traits: { aggression: 50, cunning: 50, honor: 50 } }),
                t: (k) => k,
                pickLine: () => null,
                applyPlayerDelta: (d) => { gold += d.gold ?? 0; food += d.food ?? 0; },
                applyNationDelta: (factionId, stat, delta) => { relationDeltas.push(`${factionId}:${stat}:${delta}`); },
                bestAllyOf: (exclude) => (exclude === 'wei' ? 'shu' : null),
                axesOf: () => null,
                view: {
                    show: (_v, onChoose) => { handler = onChoose; },
                    showReaction: () => undefined,
                    showFloatLines: () => undefined,
                    hide: () => undefined,
                },
                schedule: () => undefined,
            });
            const ev = { ...warEvent(), nationId: 'wei', targetNationId: 'player', effects: warEvent().effects } as unknown as WorldStageEvent;
            flow.onSeasonReport({ season: 4, events: [ev as WorldStageEvent] });
            assert.isTrue(handler !== null);
            if (handler) (handler as (id: string) => void)(choice);
            return { gold, food, relationDeltas };
        };
        picks.appease = run('appease');
        picks.fight = run('fight');
        picks.ally = run('ally');
        assert.equals(-200, picks.appease.gold);
        assert.equals(0, picks.appease.food);
        assert.isTrue(picks.appease.relationDeltas.includes('wei:relation:15'));
        assert.equals(0, picks.fight.gold);
        assert.equals(0, picks.fight.food);
        assert.equals(0, picks.ally.food);
        assert.equals(0, picks.ally.gold);
        assert.isTrue(picks.ally.relationDeltas.includes('shu:relation:10'));
        assert.isTrue(!picks.ally.relationDeltas.some((d) => d.startsWith('wei:morale')));
    });

    suite.test('toLordInteractionEvent 保留宣戰的對象與選項', () => {
        const ev = { ...warEvent(), nationId: 'wei', targetNationId: 'player' } as unknown as WorldStageEvent;
        const mapped = toLordInteractionEvent(ev);
        assert.equals('player', mapped.targetFactionId ?? '');
        assert.equals(3, mapped.playerChoices?.length ?? 0);
    });

    return suite;
}
