/**
 * EncounterCaptive.test.ts — 虎牢關俘虜改指定名單＋大廳待處理俘虜縮圖（PROG-2-12381）
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { captiveCandidateIds, captureBattleKindOf, captureFirstAvailable, DEFAULT_CAPTURE_RULES, parseCaptureRules } from '../assets/scripts/core/systems/EncounterCaptive';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { pendingPrisonerBadgeView } from '../assets/scripts/ui/core/PendingPrisonerBadge';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const ROOT = join(__dirname, '..');
const encounters: Array<{ id: string; enemyGeneralId: string; captiveGeneralIds?: string[] }> =
    JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/encounters.json'), 'utf8')).encounters;
const generals: Array<{ id: string; rarityTier?: string }> = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/generals.json'), 'utf8'));
const byId = (id: string) => encounters.find((e) => e.id === id)!;

function general(id: string, rarityTier = 'epic'): GeneralConfig {
    return { id, name: id, faction: 'enemy', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 80, int: 60, lea: 80, pol: 50, cha: 80, luk: 50, rarityTier } as unknown as GeneralConfig;
}

async function newSession(rosterIds: string[]): Promise<{ session: GameSession; adapter: MemoryStorageAdapter }> {
    const adapter = new MemoryStorageAdapter();
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore(rosterIds.map((id) => general(id, 'rare'))));
    session.setSaveService(new PlayerSaveService(adapter));
    return { session, adapter };
}

async function captureFor(session: GameSession, ids: string[]) {
    return captureFirstAvailable(ids, async (id) => session.capturePrisoner(general(id)));
}

export function createEncounterCaptiveSuite(): TestSuite {
    const suite = new TestSuite('EncounterCaptive');
    const hulao = byId('encounter-001');

    suite.test('俘虜開關：資料檔只開大地圖戰役，讀不到時用同值預設', () => {
        const raw = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/capture-rules.json'), 'utf8'));
        assert.equals(JSON.stringify(DEFAULT_CAPTURE_RULES), JSON.stringify(parseCaptureRules(raw)));
        assert.equals('worldCampaign', Object.entries(parseCaptureRules(null)).filter(([, on]) => on).map(([k]) => k).join(','));
        assert.isTrue(parseCaptureRules({ enemyGeneralCapture: { field: true } }).field, '改資料就能開');
        assert.equals('field', captureBattleKindOf(undefined, false));
        assert.equals('siege', captureBattleKindOf({ battleKind: 'siege' }, false));
        assert.equals('defense', captureBattleKindOf({ battleKind: 'defense' }, false));
        assert.equals('extreme', captureBattleKindOf({ battleKind: 'siege' }, true));
        assert.equals('worldCampaign', captureBattleKindOf({ battleKind: 'siege', worldCampaign: true }, false));
    });

    suite.test('戰後抓敵將照開關：關著不進大牢，打開才抓', async () => {
        const { BattleUIBridge } = require('../assets/scripts/battle/views/BattleUIBridge');
        const run = async (field: boolean): Promise<string[]> => {
            const captured: string[] = [];
            const original = ServiceLoader.getInstance;
            ServiceLoader.getInstance = (() => ({
                resource: { loadJson: async (path: string) => path === 'data/capture-rules'
                    ? { enemyGeneralCapture: { field } }
                    : path === 'data/encounters' ? { encounters: [{ id: 'e1', battleKind: 'field', enemyGeneralId: 'lu-bu' }] }
                        : generals },
                session: { capturePrisoner: async (g: { id: string }) => { captured.push(g.id); return null; } },
            })) as never;
            try {
                const bridge = Object.create(BattleUIBridge.prototype);
                bridge.ctx = { eg: { id: 'lu-bu' }, encounterId: 'e1' };
                bridge._captureEnemyGeneral();
                await new Promise<void>((resolve) => setTimeout(resolve, 20));
            } finally { ServiceLoader.getInstance = original; }
            return captured;
        };
        assert.equals('', (await run(false)).join(','));
        assert.equals('lu-bu', (await run(true)).join(','));
    });

    suite.test('虎牢關：敵方大將仍是呂布，但俘虜名單首選張遼、呂布不在名單', () => {
        assert.equals('lu-bu', hulao.enemyGeneralId);
        const ids = captiveCandidateIds(hulao, hulao.enemyGeneralId);
        assert.equals('zhang-liao', ids[0]);
        assert.isFalse(ids.includes('lu-bu'), '呂布不可被俘');
    });

    suite.test('虎牢關名單每位都有資料、立繪與頭像；兩位皆 SR', () => {
        const ids = captiveCandidateIds(hulao, null);
        const tiers = ids.map((id) => generals.find((g) => g.id === id)?.rarityTier);
        assert.equals('epic,epic', tiers.join(','));
        for (const id of ids) {
            const key = id.replace(/-/g, '_');
            assert.isTrue(existsSync(join(ROOT, `assets/resources/sprites/generals/${key}_portrait.png`)), `${id} 立繪`);
            assert.isTrue(existsSync(join(ROOT, `assets/resources/sprites/generals/avatars/${key}_avatar.png`)), `${id} 頭像`);
        }
    });

    suite.test('其他關卡不變：只有虎牢關有名單，沒名單的關照舊俘虜敵方主將', () => {
        for (const e of encounters.filter((x) => x.id !== 'encounter-001')) {
            assert.isTrue(e.captiveGeneralIds === undefined, `${e.id} 不該有名單`);
            assert.equals(e.enemyGeneralId, captiveCandidateIds(e, null).join(','));
        }
        assert.equals('x', captiveCandidateIds(undefined, 'x').join(','));
        assert.equals(0, captiveCandidateIds(undefined, null).length);
    });

    suite.test('GameSession：新手沒張遼 → 抓張遼，不抓呂布', async () => {
        const { session } = await newSession(['lead']);
        const got = await captureFor(session, captiveCandidateIds(hulao, 'lu-bu'));
        assert.equals('zhang-liao', got?.id ?? '');
        assert.equals('zhang-liao', session.prison.pending.map((p) => p.record.targetUid).join(','));
    });

    suite.test('GameSession：已擁有張遼 → 遞補賈詡；兩位都有 → 這關不出俘虜（董卓不在名單）', async () => {
        let { session } = await newSession(['lead', 'zhang-liao']);
        assert.equals('jia-xu', (await captureFor(session, captiveCandidateIds(hulao, null)))?.id ?? '');
        ({ session } = await newSession(['lead', 'zhang-liao', 'jia-xu']));
        assert.equals(null, await captureFor(session, captiveCandidateIds(hulao, null)));
        assert.equals(0, session.prison.pending.length);
        assert.isFalse(captiveCandidateIds(hulao, null).includes('dong-zhuo'));
    });

    suite.test('GameSession：張遼已在待處置或監獄 → 不重複，遞補下一位', async () => {
        const { session } = await newSession(['lead']);
        await captureFor(session, ['zhang-liao']);
        assert.equals('jia-xu', (await captureFor(session, captiveCandidateIds(hulao, null)))?.id ?? '');
        await session.resolvePrisoner('zhang-liao', 'imprison');
        assert.equals(null, await captureFor(session, captiveCandidateIds(hulao, null)));
    });

    suite.test('舊存檔裡的呂布待處置俘虜讀檔後保留不動', async () => {
        const { session, adapter } = await newSession(['lead']);
        await session.capturePrisoner(general('lu-bu', 'legendary'));
        const restored = new GameSession(3);
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load());
        assert.equals('lu-bu', restored.prison.pending.map((p) => p.record.targetUid).join(','));
    });

    suite.test('按「稍後」不處理 → 重載遊戲後仍在待處置；處理完才清空', async () => {
        const { session, adapter } = await newSession(['lead']);
        await captureFor(session, captiveCandidateIds(hulao, null));
        // 「稍後」只關窗，不呼叫 resolvePrisoner；重新載入
        const restored = new GameSession(3);
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load());
        assert.equals(1, restored.prison.pending.length);
        assert.isTrue(pendingPrisonerBadgeView({ pending: restored.prison.pending, onboardingDone: true, popupOpen: false }).visible);
        await restored.resolvePrisoner('zhang-liao', 'release');
        assert.equals(0, restored.prison.pending.length);
        assert.isFalse(pendingPrisonerBadgeView({ pending: restored.prison.pending, onboardingDone: true, popupOpen: false }).visible, '處理完縮圖消失');
    });

    suite.test('縮圖：單人只有紅點、多人加人數；教學中或處置窗開著不顯示', async () => {
        const { session } = await newSession(['lead']);
        await session.capturePrisoner(general('a'));
        const one = pendingPrisonerBadgeView({ pending: session.prison.pending, onboardingDone: true, popupOpen: false });
        assert.equals('●', one.dotText);
        assert.equals('a', one.leadTargetId ?? '');
        await session.capturePrisoner(general('b'));
        const two = pendingPrisonerBadgeView({ pending: session.prison.pending, onboardingDone: true, popupOpen: false });
        assert.equals('●2', two.dotText);
        assert.isFalse(pendingPrisonerBadgeView({ pending: session.prison.pending, onboardingDone: false, popupOpen: false }).visible, '教學中不蓋');
        assert.isFalse(pendingPrisonerBadgeView({ pending: session.prison.pending, onboardingDone: true, popupOpen: true }).visible);
        assert.isFalse(pendingPrisonerBadgeView({ pending: [], onboardingDone: true, popupOpen: false }).visible);
    });

    suite.test('縮圖版面：橫直兩版都有 btnPendingPrisoner，點擊區 ≥ 44', () => {
        for (const f of ['lobby-main-screen.layout.json', 'lobby-main-screen.layout.portrait.json']) {
            const layout = JSON.parse(readFileSync(join(ROOT, 'assets/resources/ui-spec/layouts', f), 'utf8'));
            let found: { width: number; height: number; widget?: unknown } | null = null;
            const walk = (n: any): void => { if (n.id === 'btnPendingPrisoner') found = n; for (const c of n.children ?? []) walk(c); };
            walk(layout.root);
            assert.isTrue(found !== null, `${f} 缺縮圖鈕`);
            assert.isTrue((found as any).width >= 44 && (found as any).height >= 44);
            assert.isTrue(Boolean((found as any).widget), '要用錨點');
        }
    });

    return suite;
}
