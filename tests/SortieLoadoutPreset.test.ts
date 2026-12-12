/**
 * SortieLoadoutPreset.test.ts — 出征編制預設與推薦（DEP-14）
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { resolvePreset, hasUsablePreset, savePresetFor, normalizePresetV2, resolvePresetDeck, resolveSlotLeaders } from '../assets/scripts/core/systems/SortieLoadoutPreset';
import { normalizeSortiePresets } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const officer = (id: string, name: string, extra: Partial<GeneralConfig> = {}): GeneralConfig => ({
    id, name, faction: 'player', age: 25, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as GeneralConfig);

async function session(): Promise<GameSession> {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore([
        officer('cao-cao', '曹操', { lea: 95 }),
        officer('xun-yu', '荀彧', { int: 95, pol: 90 }),
        officer('cao-ren', '曹仁', { lea: 85, pol: 50 }),
    ]));
    assert.isTrue(await s.setLeadGeneral('cao-cao'));
    return s;
}

function presetStore() {
    let store: Record<string, { strategistUid: string | null; deputyUid: string | null }> = {};
    return {
        get: () => store,
        set: (next: typeof store) => { store = next; },
    };
}

export function createSortieLoadoutPresetSuite(): TestSuite {
    const suite = new TestSuite('SortieLoadoutPreset (出征編制預設與推薦 DEP-14)');

    suite.test('解析預設：失效的人選改為不派，不替換成別人', () => {
        const deployable = new Set(['xun-yu']);
        const resolved = resolvePreset({ strategistUid: 'xun-yu', deputyUid: 'cao-ren' }, 'cao-cao', deployable);
        assert.equals('xun-yu', resolved.strategistUid);
        assert.equals(null, resolved.deputyUid);
    });

    suite.test('解析預設：主將本人、參謀與後勤同一人，都不保留', () => {
        const deployable = new Set(['cao-cao', 'xun-yu']);
        assert.equals(null, resolvePreset({ strategistUid: 'cao-cao', deputyUid: null }, 'cao-cao', deployable).strategistUid);
        const dup = resolvePreset({ strategistUid: 'xun-yu', deputyUid: 'xun-yu' }, 'cao-cao', deployable);
        assert.equals('xun-yu', dup.strategistUid);
        assert.equals(null, dup.deputyUid);
    });

    suite.test('沒有預設或全部失效：不可推薦', () => {
        assert.isFalse(hasUsablePreset(resolvePreset(undefined, 'cao-cao', new Set())));
    });

    suite.test('儲存預設是每位主將一組，覆寫舊的，不改原 store', () => {
        const before = {};
        const after = savePresetFor(before, 'cao-cao', { strategistUid: 'xun-yu', deputyUid: null });
        assert.equals(0, Object.keys(before).length);
        assert.equals('xun-yu', after['cao-cao'].strategistUid);
    });

    suite.test('控制器：儲存目前編制，之後套用可還原', async () => {
        const s = await session();
        const store = presetStore();
        const ctrl = new SortieSetupController({ session: s, presets: store });
        assert.isTrue(s.setSortieSupport('xun-yu', 'cao-ren').ok);
        assert.isTrue(ctrl.savePreset());

        assert.isTrue(s.setSortieSupport(null, null).ok);
        assert.isTrue(ctrl.applyPreset());
        assert.equals('xun-yu', s.getSortieSupportSummary('cao-cao').strategist?.id ?? null);
        assert.equals('cao-ren', s.getSortieSupportSummary('cao-cao').deputy?.id ?? null);
    });

    suite.test('控制器：沒有預設儲存或預設全部失效時，套用回傳 false 且不改編制', async () => {
        const s = await session();
        assert.isFalse(new SortieSetupController({ session: s }).applyPreset());
        const store = presetStore();
        store.set({ 'cao-cao': { strategistUid: 'gone', deputyUid: null } });
        assert.isFalse(new SortieSetupController({ session: s, presets: store }).applyPreset());
        assert.equals(null, s.sortieSupport.strategistUid);
    });

    suite.test('V2：舊版預設讀入補 deck／slotLeaders 空陣列，不丟棄參謀後勤', () => {
        const v2 = normalizePresetV2({ strategistUid: 'xun-yu', deputyUid: 'cao-ren' }, 'cao-cao');
        assert.equals(2, v2?.version);
        assert.equals('xun-yu', v2?.strategistUid);
        assert.equals(0, v2?.deck.length);
        assert.equals(0, v2?.slotLeaders.length);
        assert.equals(null, v2?.savedAtSeason);
        assert.equals(undefined, normalizePresetV2(undefined, 'cao-cao'));
    });

    suite.test('V2：儲存帶 deck、slotLeaders、季數；解析時失效的卡與帶隊置空', () => {
        const store = savePresetFor({}, 'cao-cao', { strategistUid: null, deputyUid: null },
            { deck: ['t1', 't2', 'gone'], slotLeaders: ['xun-yu', 'x', null], savedAtSeason: 3 });
        const v2 = normalizePresetV2(store['cao-cao'], 'cao-cao');
        assert.equals(3, v2?.deck.length);
        assert.equals(3, v2?.savedAtSeason);
        const deck = resolvePresetDeck(v2?.deck, new Set(['t1', 't2']));
        assert.equals(2, deck.deck.length);
        assert.equals('gone', deck.dropped[0]);
        const leaders = resolveSlotLeaders(v2?.slotLeaders, 'cao-cao', new Set(['xun-yu']));
        assert.equals('xun-yu', leaders[0]);
        assert.equals(null, leaders[1]);
        assert.equals(3, leaders.length);
    });

    suite.test('控制器：儲存預設含卡組，套用時失效卡不替補並顯示原因', async () => {
        const s = await session();
        const store = presetStore();
        const cards = [{ cardId: 't1', name: '虎符一', unitType: 'infantry', rarity: 'N' }, { cardId: 't2', name: '虎符二', unitType: 'infantry', rarity: 'N' }];
        const owned: Record<string, { templateId: string }> = { u1: { templateId: 't1' }, u2: { templateId: 't2' } };
        const sess = Object.create(s, { tallyCards: { get: () => owned } }) as GameSession;
        const ctrl = new SortieSetupController({
            session: sess, presets: store, currentSeason: () => 2,
            prebattle: { weights: null, encounters: () => [], currentEncounterId: () => null, cards: () => cards as never },
        });
        await sess.setDeck(['t1', 't2'], ['t1', 't2']);
        assert.isTrue(ctrl.savePreset());
        const saved = store.get()['cao-cao'] as unknown as { deck: string[]; savedAtSeason: number };
        assert.equals(2, saved.deck.length);
        assert.equals(2, saved.savedAtSeason);

        delete owned.u2;
        await sess.setDeck([], ['t1', 't2']);
        assert.isTrue(ctrl.applyPreset());
        assert.equals(1, sess.deck.length);
        assert.equals('t1', sess.deck[0]);
    });

    suite.test('V2 預設經存檔讀回正規化後不遺失欄位', () => {
        const store = savePresetFor({}, 'cao-cao', { strategistUid: 'xun-yu', deputyUid: 'cao-ren' },
            { deck: ['t1', 't2'], slotLeaders: ['cao-ren', null], savedAtSeason: 7 });
        const loaded = normalizeSortiePresets(JSON.parse(JSON.stringify(store)));
        assert.equals(JSON.stringify(store), JSON.stringify(loaded));
        assert.equals(2, loaded['cao-cao'].deck.length);
        assert.equals('cao-ren', loaded['cao-cao'].slotLeaders[0]);
        assert.equals(7, loaded['cao-cao'].savedAtSeason);
    });

    suite.test('舊存檔只有參謀／後勤，讀入補 V2 預設值', () => {
        const loaded = normalizeSortiePresets({ 'cao-cao': { strategistUid: 'xun-yu', deputyUid: null }, bad: 5 });
        const e = loaded['cao-cao'];
        assert.equals('xun-yu', e.strategistUid);
        assert.equals(null, e.deputyUid);
        assert.equals(2, e.version);
        assert.equals(0, e.deck.length);
        assert.equals(0, e.slotLeaders.length);
        assert.equals(null, e.savedAtSeason);
        assert.equals(undefined, loaded.bad);
    });

    return suite;
}
