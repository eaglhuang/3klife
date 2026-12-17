/**
 * LordInteraction.test.ts — 諸侯來訪互動：選項套用效果、飄字、多件事件依序排隊。
 * 事件用 fixture（A 的季度事件合併前先用假資料）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    LordInteractionController,
    buildInteractionView,
    describeEffects,
    fillHeadline,
    lordTone,
    resolveVariant,
    type FactionStatTable,
    type LordInteractionEvent,
    type LordProfile,
} from '../assets/scripts/ui/core/LordInteractionController';

const NAMES: Record<string, string> = { cao_cao: '曹操', liu_bei: '劉備', yuan_shao: '袁紹' };
const nameOf = (id: string): string => NAMES[id] ?? id;

const startTable = (): FactionStatTable => ({
    player: { gold: 1000, food: 500 },
    cao_cao: { relation: 30 },
});

const trader: LordInteractionEvent = {
    id: 'ev_trade_cao',
    season: 2,
    kind: 'trade',
    actorFactionId: 'cao_cao',
    targetFactionId: 'player',
    headlineKey: 'worldStage.fixture.trade.headline',
    involvesPlayer: true,
    playerChoices: [
        { id: 'buy', labelKey: 'worldStage.choice.buy', effects: [{ factionId: 'player', stat: 'gold', delta: -300 }, { factionId: 'cao_cao', stat: 'relation', delta: 10 }] },
        { id: 'decline', labelKey: 'worldStage.choice.decline', effects: [] },
    ],
};

const gift: LordInteractionEvent = {
    id: 'ev_gift_liu',
    season: 2,
    kind: 'gift',
    actorFactionId: 'liu_bei',
    headlineKey: 'worldStage.fixture.gift.headline',
    involvesPlayer: true,
    playerChoices: [
        { id: 'accept', labelKey: 'worldStage.choice.accept', effects: [] },
        { id: 'return', labelKey: 'worldStage.choice.return', effects: [{ factionId: 'player', stat: 'food', delta: -100 }] },
    ],
};

const rumor: LordInteractionEvent = {
    id: 'ev_rumor_npc',
    season: 2,
    kind: 'domestic',
    actorFactionId: 'yuan_shao',
    headlineKey: 'worldStage.fixture.domestic.headline',
    involvesPlayer: false,
};

const assassin: LordInteractionEvent = {
    id: 'ev_assassin_yuan',
    season: 3,
    kind: 'assassination',
    actorFactionId: 'yuan_shao',
    targetFactionId: 'player',
    headlineKey: 'worldStage.fixture.assassination.headline',
    involvesPlayer: true,
    variant: 'assassin_caught',
    playerChoices: [
        { id: 'jail', labelKey: 'worldStage.choice.jail', effects: [{ factionId: 'player', stat: 'prestige', delta: 5 }] },
        { id: 'release', labelKey: 'worldStage.choice.release', effects: [{ factionId: 'yuan_shao', stat: 'relation', delta: 10 }] },
        { id: 'ignore', labelKey: 'worldStage.choice.ignore', effects: [] },
    ],
};

export function createLordInteractionSuite(): TestSuite {
    const suite = new TestSuite('LordInteraction');

    suite.test('選項套用效果：金錢 −300、與曹操關係 +10；飄字照寫；未改動原表', () => {
        const c = new LordInteractionController(startTable(), nameOf);
        c.enqueue([trader]);
        const result = c.choose('buy');
        assert.isTrue(result !== null);
        assert.equals(700, result!.table.player.gold);
        assert.equals(40, result!.table.cao_cao.relation);
        assert.equals(1000, startTable().player.gold);
        assert.equals(JSON.stringify(['金錢 −300', '與曹操關係 +10']), JSON.stringify(result!.lines.map((l) => l.text)));
        assert.isFalse(result!.lines[0].positive);
        assert.isTrue(result!.lines[1].positive);
    });

    suite.test('選不存在的選項：不套用、回 null，目前事件不前進', () => {
        const c = new LordInteractionController(startTable(), nameOf);
        c.enqueue([trader]);
        assert.isTrue(c.choose('not_exist') === null);
        assert.equals(1000, c.resources.player.gold);
        assert.equals(trader.id, c.current!.id);
    });

    suite.test('多件事件排隊：只收 involvesPlayer 的，依原順序一件件彈，全部處理完 next 為 null', () => {
        const c = new LordInteractionController(startTable(), nameOf);
        const added = c.enqueue([trader, rumor, gift, assassin]);
        assert.equals(3, added);
        assert.equals(3, c.remaining);
        assert.equals('ev_trade_cao', c.current!.id);
        const first = c.choose('decline');
        assert.equals('ev_gift_liu', first!.next!.id);
        const second = c.choose('return');
        assert.equals(400, second!.table.player.food);
        assert.equals('ev_assassin_yuan', second!.next!.id);
        const third = c.choose('release');
        assert.isTrue(third!.next === null);
        assert.equals(0, c.remaining);
        assert.equals(10, c.resources.yuan_shao.relation);
    });

    suite.test('選項數量：2～3 個；沒給選項時只有一個「知道了」且不改數值', () => {
        const c = new LordInteractionController(startTable(), nameOf);
        c.enqueue([assassin, { ...rumor, involvesPlayer: true }]);
        assert.equals(3, c.options.length);
        c.choose('ignore');
        assert.equals(1, c.options.length);
        assert.equals('ack', c.options[0].id);
        const before = JSON.stringify(c.resources);
        c.choose('ack');
        assert.equals(before, JSON.stringify(c.resources));
    });

    suite.test('飄字：delta 為 0 不顯示；關係類用對方勢力名；未知 stat 原樣顯示', () => {
        const lines = describeEffects([
            { factionId: 'player', stat: 'gold', delta: 0 },
            { factionId: 'liu_bei', stat: 'relation', delta: -5 },
            { factionId: 'player', stat: 'morale', delta: 2 },
        ], nameOf);
        assert.equals(JSON.stringify(['與劉備關係 −5', 'morale +2']), JSON.stringify(lines.map((l) => l.text)));
    });

    suite.test('互動樣態：有效 variant 優先；沒有就依種類推；語氣依個性最突出的一項', () => {
        assert.equals('assassin_caught', resolveVariant(assassin));
        assert.equals('grain_loan', resolveVariant({ kind: 'diplomacy' }));
        assert.equals('aid_request', resolveVariant({ kind: 'diplomacy', variant: 'aid_request' }));
        assert.equals('generic', resolveVariant({ kind: 'disaster', variant: 'bogus' }));
        assert.equals('bold', lordTone({ aggression: 90, cunning: 40, honor: 20 }));
        assert.equals('cunning', lordTone({ aggression: 40, cunning: 85, honor: 30 }));
        assert.equals('honest', lordTone({ aggression: 20, cunning: 20, honor: 80 }));
        assert.equals('calm', lordTone({ aggression: 30, cunning: 30, honor: 30 }));
    });

    suite.test('畫面資料：無頭像用勢力色塊加姓氏；台詞與標題走佔位鍵；選項為正規化後的 2～3 個', () => {
        const lord: LordProfile = {
            factionId: 'cao_cao',
            surname: '曹',
            displayName: '曹操',
            factionColor: '#3a6ea5',
            traits: { aggression: 40, cunning: 85, honor: 30 },
        };
        const seen: string[] = [];
        const t = (key: string): string => { seen.push(key); return key; };
        const view = buildInteractionView(trader, lord, t);
        assert.equals('worldStage.interaction.title.trade_invite', view.title);
        assert.equals('worldStage.lord.line.cunning.trade_invite', view.opening);
        assert.equals('color', view.portrait.kind);
        assert.equals(2, view.options.length);
        assert.equals('buy', view.options[0].id);
        assert.isTrue(seen.includes('worldStage.fixture.trade.headline'));
    });
    suite.test('畫面資料：有頭像路徑就用頭像', () => {
        const lord: LordProfile = {
            factionId: 'liu_bei',
            surname: '劉',
            displayName: '劉備',
            factionColor: '#2e7d32',
            portraitPath: 'data/portraits/liu_bei',
            traits: { aggression: 20, cunning: 20, honor: 90 },
        };
        const view = buildInteractionView(gift, lord, (k) => k);
        assert.equals('avatar', view.portrait.kind);
        assert.equals('worldStage.lord.line.honest.gift', view.opening);
    });

    suite.test('戰爭威脅內文：{actor} 用事件帶的值替換（PROG-2-12475）', () => {
        const lord: LordProfile = { factionId: 'wei', surname: '曹', displayName: '曹操', factionColor: '#3a6ea5', traits: { aggression: 60, cunning: 60, honor: 40 } };
        const war: LordInteractionEvent = { ...trader, headlineKey: 'world.event.war_declare_formal.headline', headlineVars: { actor: '魏' } };
        const t = (key: string): string => (key === 'world.event.war_declare_formal.headline' ? '{actor}向主公下了戰書' : key);
        assert.equals('魏向主公下了戰書', buildInteractionView(war, lord, t).body);
    });

    suite.test('戰爭威脅內文：沒有名字時拿掉佔位字，句子不含 {actor}（PROG-2-12475）', () => {
        const lord: LordProfile = { factionId: 'wei', surname: '曹', displayName: '曹操', factionColor: '#3a6ea5', traits: { aggression: 60, cunning: 60, honor: 40 } };
        const war: LordInteractionEvent = { ...trader, headlineKey: 'world.event.war_declare_formal.headline' };
        const t = (key: string): string => (key === 'world.event.war_declare_formal.headline' ? '{actor}向主公下了戰書' : key);
        const body = buildInteractionView(war, lord, t).body;
        assert.isFalse(body.includes('{'), '不留佔位字');
        assert.equals('向主公下了戰書', body);
    });

    suite.test('fillHeadline：有值的替換、缺值的拿掉、沒有佔位字的原樣', () => {
        assert.equals('舉兵問罪，指主公失信', fillHeadline('{actor}舉兵問罪，指主公失信', { actor: '' }));
        assert.equals('派劉備來援', fillHeadline('派{name}來援', { name: '劉備' }));
        assert.equals('向主公下了戰書', fillHeadline('{actor}向主公下了戰書', {}));
        assert.equals('整軍迎戰', fillHeadline('整軍迎戰'));
    });

    return suite;
}
