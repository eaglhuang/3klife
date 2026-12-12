/**
 * LordPersonality.test.ts — 諸侯個性：讀七軸（NATION id 與 extraLords）、語氣用三軸、
 * 效果依個性換算（好排場送禮加成、重信違約加重、只套到指定 stat、夾在係數範圍、非零不縮成 0）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildInteractionView, loadLordPortrait, lordTone, type LordInteractionEvent } from '../assets/scripts/ui/core/LordInteractionController';
import {
    DEFAULT_EFFECT_TUNING,
    axesOfLord,
    effectMultiplier,
    LORD_PORTRAIT_PATHS,
    lordProfileOf,
    rulerNameOf,
    scaleEffect,
    scaleLordEvent,
    traitsOfAxes,
    type AxisMap,
    type EffectTuning,
} from '../assets/scripts/ui/core/LordPersonality';
import { LordInteractionFlow, toLordInteractionEvent } from '../assets/scripts/ui/core/LordInteractionFlow';
import type { WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';

const neutral: AxisMap = { aggression: 50, ambition: 50, greed: 50, honor: 50, cunning: 50, charm: 50, caution: 50 };

function fixtureEvent(): LordInteractionEvent {
    return {
        id: 'ev_gift_portrait', season: 1, kind: 'gift', actorFactionId: 'wei', headlineKey: 'k', involvesPlayer: true,
        playerChoices: [{ id: 'take', labelKey: 'l', effects: [] }],
    };
}

export function createLordPersonalitySuite(): TestSuite {
    const suite = new TestSuite('LordPersonality (諸侯個性換算)');

    suite.test('讀個性：NATION id 與 extraLords 都查得到；查不到回 null', () => {
        const wei = axesOfLord('wei');
        assert.equals(95, wei?.cunning ?? -1);
        assert.equals('曹操', rulerNameOf('wei') ?? '');
        assert.isTrue(axesOfLord('dongzhuo') !== null);
        assert.isTrue(axesOfLord('no-such-lord') === null);
    });

    suite.test('語氣三軸：缺資料用中性 50；曹操（詭計高）語氣為 cunning', () => {
        assert.equals(50, traitsOfAxes(null).honor);
        const profile = lordProfileOf('wei', '曹操');
        assert.equals(95, profile.traits.cunning);
        assert.equals('cunning', lordTone(profile.traits));
        assert.equals('曹', profile.surname);
    });

    suite.test('好排場送禮：charm 高時，邦交正向效果放大（10 → 14）；中性不變', () => {
        const gift = { factionId: 'wei', stat: 'relation', delta: 10 };
        assert.equals(14, scaleEffect('gift', gift, { ...neutral, charm: 85 }).delta);
        assert.equals(10, scaleEffect('gift', gift, neutral).delta);
    });

    suite.test('重信違約：honor 高時，邦交負向懲罰加重（-10 → -15）；只套到 relation，金錢不動', () => {
        const honor = { ...neutral, honor: 90 };
        assert.equals(-15, scaleEffect('domestic', { factionId: 'liu_bei', stat: 'relation', delta: -10 }, honor).delta);
        assert.equals(-300, scaleEffect('domestic', { factionId: 'player', stat: 'gold', delta: -300 }, honor).delta);
    });

    suite.test('愛財經商：greed 高時，經商的金錢收入放大（100 → 132）；非 trade 不動', () => {
        const greedy = { ...neutral, greed: 90 };
        assert.equals(132, scaleEffect('trade', { factionId: 'player', stat: 'gold', delta: 100 }, greedy).delta);
        assert.equals(100, scaleEffect('gift', { factionId: 'player', stat: 'gold', delta: 100 }, greedy).delta);
    });

    suite.test('係數夾在 min～max；非零效果不會被縮成 0', () => {
        const wild: EffectTuning = {
            minMultiplier: 0.25,
            maxMultiplier: 2,
            effectRules: [{ kind: '*', axis: 'charm', factor: 5, when: 'any' }],
        };
        assert.equals(2, effectMultiplier('gift', { stat: 'relation', delta: 1 }, { charm: 100 }, wild));
        assert.equals(20, scaleEffect('gift', { factionId: 'wei', stat: 'relation', delta: 10 }, { charm: 100 }, wild).delta);
        const tiny: EffectTuning = {
            minMultiplier: 0.25,
            maxMultiplier: 2,
            effectRules: [{ kind: '*', axis: 'charm', factor: -1, when: 'any' }],
        };
        assert.equals(0.25, effectMultiplier('gift', { stat: 'relation', delta: 1 }, { charm: 100 }, tiny));
        assert.equals(1, scaleEffect('gift', { factionId: 'wei', stat: 'relation', delta: 1 }, { charm: 100 }, tiny).delta);
    });

    suite.test('整件事件換算：事件效果與每個選項都依發動諸侯的個性換算；種類決定套用哪條規則', () => {
        const event: LordInteractionEvent = {
            id: 'ev_gift', season: 1, kind: 'gift', actorFactionId: 'wei', headlineKey: 'k', involvesPlayer: true,
            effects: [{ factionId: 'wei', stat: 'relation', delta: 10 }],
            playerChoices: [{ id: 'take', labelKey: 'l', effects: [{ factionId: 'wei', stat: 'relation', delta: 20 }] }],
        };
        const scaled = scaleLordEvent(event, { ...neutral, charm: 85 }, DEFAULT_EFFECT_TUNING);
        assert.equals(14, scaled.effects?.[0].delta ?? 0);
        assert.equals(27, scaled.playerChoices?.[0].effects[0].delta ?? 0);
        assert.equals(10, event.effects?.[0].delta ?? 0);
    });

    suite.test('流程接上個性：發動諸侯 charm 高，選完後寫回的邦交效果較大', () => {
        const ev = {
            id: 'ws-1-0-gift', season: 1, kind: 'gift', nationId: 'wei', headlineKey: 'k', involvesPlayer: true, effects: [],
            playerChoices: [{ id: 'take', labelKey: 'l', effects: [{ factionId: 'wei', stat: 'relation', delta: 10 }] }],
        } as unknown as WorldStageEvent;
        assert.equals('gift', toLordInteractionEvent(ev).kind);
        const nationCalls: { factionId: string; stat: string; delta: number }[] = [];
        let onChoose: ((id: string) => void) | null = null;
        const flow = new LordInteractionFlow({
            table: { player: { gold: 0, food: 0 } },
            nameOf: (id) => id,
            profileOf: (id) => lordProfileOf(id, id),
            t: (k) => k,
            pickLine: () => null,
            applyPlayerDelta: () => undefined,
            applyNationDelta: (factionId, stat, delta) => { nationCalls.push({ factionId, stat, delta }); },
            axesOf: () => ({ ...neutral, charm: 85 }),
            view: {
                show: (_view, handler) => { onChoose = handler; },
                showReaction: () => undefined,
                showFloatLines: () => undefined,
                hide: () => undefined,
            },
            schedule: () => undefined,
        });
        flow.onSeasonReport({ season: 1, events: [ev] });
        assert.isTrue(onChoose !== null);
        if (onChoose) (onChoose as (id: string) => void)('take');
        assert.equals(14, nationCalls[0]?.delta ?? 0);
    });

    // ── Q 頭接線（portraitPath → loader → 備援）──
    const SIX = ['liubiao', 'gongsunzan', 'taoqian', 'kongrong', 'sunjian', 'dongzhuo'];
    suite.test('六位諸侯的 portraitPath 都對得到實際資源檔', () => {
        const root = path.resolve(__dirname, '..', 'assets', 'resources');
        for (const id of SIX) {
            const p = LORD_PORTRAIT_PATHS[id];
            assert.isTrue(!!p, `${id} 缺 portraitPath`);
            assert.isTrue(fs.existsSync(path.join(root, `${p}.png`)), `${id} 的 ${p}.png 不存在`);
            assert.isTrue(fs.existsSync(path.join(root, `${p}.png.meta`)), `${id} 的 ${p}.png.meta 不存在`);
        }
    });
    suite.test('lordProfileOf：有 Q 頭的諸侯帶 portraitPath，沒有的維持姓氏備援', () => {
        assert.equals('sprites/generals/qhead/gong_sun_zan_qhead', lordProfileOf('gongsunzan', '公孫瓚').portraitPath);
        assert.equals(undefined, lordProfileOf('wei', '曹操').portraitPath);
        const view = buildInteractionView(fixtureEvent(), lordProfileOf('wei', '曹操'), (k) => k);
        assert.equals('color', view.portrait.kind);
    });
    suite.test('有路徑時走 loader 並拿到 SpriteFrame；avatar 畫面資料帶備援姓氏與色', async () => {
        const seen: string[] = [];
        const frame = await loadLordPortrait<string>('sprites/generals/qhead/liu_biao_qhead', async (p) => { seen.push(p); return 'frame'; });
        assert.equals('frame', frame);
        assert.equals('sprites/generals/qhead/liu_biao_qhead', seen[0]);
        const view = buildInteractionView(fixtureEvent(), lordProfileOf('liubiao', '劉表'), (k) => k);
        assert.equals('avatar', view.portrait.kind);
        if (view.portrait.kind === 'avatar') {
            assert.equals('劉', view.portrait.surname);
            assert.equals('sprites/generals/qhead/liu_biao_qhead', view.portrait.path);
        }
    });
    suite.test('路徑錯（loader 拋錯或回空）時回 null，由面板退回姓氏備援', async () => {
        assert.equals(null, await loadLordPortrait<string>('bad/path', async () => { throw new Error('missing'); }));
        assert.equals(null, await loadLordPortrait<string>('bad/path', async () => null));
    });

    return suite;
}
