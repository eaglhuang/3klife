/**
 * TallySlotController.test.ts — 武將詳情虎符裝上／更換／卸下／沒收（tally-equip-spec）
 */
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { TigerTallyCard } from '../assets/scripts/core/models/TigerTallyCard';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import {
    buildTallySlotState, previewTallyConfiscate, previewTallyEquip, previewTallyUnequip, TallySlotActions,
} from '../assets/scripts/core/systems/TallySlotController';
import { generalDetailLayout, heroRects } from '../assets/scripts/ui/general-detail/GeneralDetailLayout';
import { loyaltyText } from '../assets/scripts/ui/general-detail/TallySlotText';
import { TestSuite, assert } from './TestRunner';

function card(uid: string, quality: 'R' | 'SSR'): TigerTallyCard {
    return { uid, templateId: 'tiger-tally-bai-ma', sourceGeneralUid: 'src', quality, score: 0, source: 'reward', producedSeason: 1, troopType: 'cavalry' };
}

async function build(cards: TigerTallyCard[]): Promise<{ session: GameSession; saves: () => number }> {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore(['g-a', 'g-b'].map((id) => ({ id, name: `名-${id}`, templateId: `tpl-${id}`, status: 'alive' }) as unknown as GeneralConfig)));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    s.setAutoSave(false);
    s.startNewGame(5);
    await s.registerTallyCards(cards);
    let count = 0;
    const save = s.save.bind(s);
    s.save = async () => { count++; return save(); };
    s.setAutoSave(true);
    return { session: s, saves: () => count };
}

function loyalty(s: GameSession, id: string): number | undefined {
    return s.tallyLoyalty[id]?.loyalty;
}

export function createTallySlotControllerSuite(): TestSuite {
    const suite = new TestSuite('TallySlotController (虎符裝卸)');

    suite.test('空槽裝上：預覽等於實際、只存一次檔', async () => {
        const { session, saves } = await build([card('t1', 'R')]);
        const state = buildTallySlotState(session, 'g-a')!;
        const preview = previewTallyEquip(session, state, state.candidates[0].card);
        const result = await new TallySlotActions(session).equip('g-a', 't1');
        assert.isTrue(result?.ok === true);
        assert.equals('t1', session.tallyOf('g-a') ?? '');
        assert.equals(1, saves());
        assert.isTrue(preview.kind === 'change' && preview.before === 50 && preview.after === loyalty(session, 'g-a'));
    });

    suite.test('更換只扣一次舊虎符的卸下分，舊卡回君主、只存一次檔', async () => {
        const { session, saves } = await build([card('t1', 'SSR'), card('t2', 'R')]);
        await session.equipTally('t1', 'g-a');
        const before = saves();
        const state = buildTallySlotState(session, 'g-a')!;
        const preview = previewTallyEquip(session, state, state.candidates[0].card);
        const unequip = previewTallyUnequip(session, state)!;
        assert.equals(JSON.stringify(unequip), JSON.stringify(preview));
        await new TallySlotActions(session).equip('g-a', 't2');
        assert.equals('t2', session.tallyOf('g-a') ?? '');
        assert.isTrue(session.tallyHoldings['t1'] === null);
        assert.equals(before + 1, saves());
        assert.isTrue(preview.kind === 'change' && preview.after === loyalty(session, 'g-a'));
    });

    suite.test('卸下後本季再卸：預覽是季限，改走強行沒收，預覽等於實際', async () => {
        const { session } = await build([card('t1', 'SSR')]);
        const actions = new TallySlotActions(session);
        await actions.equip('g-a', 't1');
        const state = buildTallySlotState(session, 'g-a')!;
        assert.equals('season_limit', previewTallyUnequip(session, state)!.kind);
        const blocked = await actions.unequip('g-a');
        assert.isTrue(blocked?.ok === false && blocked.reason === 'SEASON_LIMIT');
        assert.equals('t1', session.tallyOf('g-a') ?? '');
        const preview = previewTallyConfiscate(session, 'g-a');
        assert.equals(true, await actions.confiscate('g-a'));
        assert.isTrue(session.tallyOf('g-a') === null);
        assert.isTrue(preview.kind === 'change' && preview.after === loyalty(session, 'g-a'));
    });

    suite.test('連點只生效一次', async () => {
        const { session, saves } = await build([card('t1', 'R'), card('t2', 'R')]);
        const actions = new TallySlotActions(session);
        const [first, second] = await Promise.all([actions.equip('g-a', 't1'), actions.equip('g-a', 't2')]);
        assert.isTrue(first?.ok === true && second === null);
        assert.equals(1, saves());
    });

    suite.test('別人身上的列出但不能選；沒有虎符時清單為空；不在名冊不顯示', async () => {
        const { session } = await build([card('t1', 'R'), card('t2', 'R')]);
        await session.equipTally('t1', 'g-b');
        const state = buildTallySlotState(session, 'g-a')!;
        assert.equals('t2,t1', state.candidates.map((c) => c.card.uid).join());
        assert.equals('名-g-b', state.candidates[1].holderName ?? '');
        const stolen = await new TallySlotActions(session).equip('g-a', 't1');
        assert.isTrue(stolen?.ok === false);
        assert.isTrue(loyalty(session, 'g-a') === undefined, '失敗不能動忠誠');
        assert.equals('g-a', buildTallySlotState(session, 'tpl-g-a')!.generalId);
        assert.isTrue(buildTallySlotState(session, 'nobody') === null);
        const empty = await build([]);
        assert.equals(0, buildTallySlotState(empty.session, 'g-a')!.candidates.length);
    });

    suite.test('確認窗文字：忠誠前後值與鎖定', () => {
        const change = loyaltyText({ kind: 'change', before: 50, after: 30 });
        assert.isTrue('key' in change && change.args?.join() === '50,30');
        const locked = loyaltyText({ kind: 'locked' });
        assert.isTrue('key' in locked && locked.zhTW === '忠誠不受影響');
    });

    suite.test('忠誠小籤點擊區：至少 44 css，不壓到左右換人箭頭', () => {
        for (const [sw, sh, css] of [[780, 1688, 375 / 780], [1920, 886, 812 / 1920]]) {
            const L = generalDetailLayout(sw, sh);
            const scale = L.scale * css;
            const tag = L.portrait ? heroRects(L).loyaltyTag : L.loyaltyTag;
            const prev = L.portrait ? heroRects(L).prev : L.prev;
            const pad = Math.max(0, (105 - tag.h) / 2);
            const hit = { ...tag, y: tag.y - pad, h: tag.h + pad * 2 };
            assert.isTrue(hit.w * scale >= 44 && hit.h * scale >= 44, `點擊區 ${hit.w * scale}x${hit.h * scale}`);
            assert.isTrue(hit.y + hit.h <= prev.y || prev.y + prev.h <= hit.y || hit.x + hit.w <= prev.x || prev.x + prev.w <= hit.x, '壓到箭頭');
        }
    });

    return suite;
}
