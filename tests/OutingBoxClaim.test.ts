/**
 * OutingBoxClaim.test.ts — 出巡滿分盲盒真的入帳（總PM 12/22）
 *
 * 鎖住：盒表接得到帳的獎項都有 reward-config 套件且數量一致；裁減後的盒表只剩可入帳種類；
 * 開盒走 reward.claim，入帳量＝顯示量；同一次出巡（同種子）連點只入帳一次；不同種子各入帳一次。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { registerOutingBoxEffects } from '../assets/scripts/core/outing/OutingBoxEffects';
import { BOX_CLAIMABLE_TYPES, outingBoxBundleId, outingBoxGrantKey, parseMysteryBoxTable, restrictBoxTable, rollBox } from '../assets/scripts/core/outing/MysteryBox';
import type { BoxKind } from '../assets/scripts/core/outing/MysteryBox';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { OutingFlow } from '../assets/scripts/ui/outing/OutingFlow';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';

const dataDir = path.join(__dirname, '..', 'assets', 'resources', 'data');
const rewardConfig = normalizeRewardConfig(JSON.parse(fs.readFileSync(path.join(dataDir, 'reward-config.json'), 'utf8')));
const boxTable = parseMysteryBoxTable(JSON.parse(fs.readFileSync(path.join(dataDir, 'mystery-box.json'), 'utf8')));

class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = {};
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}

const child = (): GeneralConfig => ({ id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, ep: 10 }) as unknown as GeneralConfig;

async function rig(): Promise<{ session: GameSession; wallet: FakeWallet }> {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([child()]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.4);
    await session.load();
    const wallet = new FakeWallet();
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()));
    bundle.setWallet(wallet);
    bundle.setItemAuthority(session.itemAuthority());
    bundle.setRewardAuthority(session.rewardAuthority());
    bundle.setRewardConfig(rewardConfig);
    // 與 ServiceLoader 的 grain 效果同寫法（府庫軍糧入帳，回實際入帳量；失敗回滾扣回）
    bundle.registerRewardEffect('grain', (effect) => {
        const amount = typeof effect.amount === 'number' ? Math.trunc(effect.amount) : 0;
        const { applied } = session.creditMilitaryFood(amount);
        return { applied: { ...effect, amount: applied }, trace: [`GRAIN+${applied}`], undo: async () => { session.creditMilitaryFood(-applied); } };
    });
    registerOutingBoxEffects((kind, handler) => bundle.registerRewardEffect(kind, handler), session);
    session.setRewardApi(bundle.api);
    return { session, wallet };
}

interface Btn { label: string; corner?: boolean; onClick: () => void }

/** 不畫面板、只記內容的出巡流程；claimed 用主存檔的發放紀錄查 */
function boardRig(session: GameSession): { flow: OutingFlow; shown: { body: string; buttons: Btn[] }; runIds: string[] } {
    const roster = [{ id: 'g1', name: '甲', str: 60, lea: 60, int: 60, cha: 60, pol: 60 }];
    const flow = new OutingFlow({} as never, roster, 'lobby', 'season3', () => undefined, undefined, async () => 1);
    const shown = { body: '', buttons: [] as Btn[] };
    const runIds: string[] = [];
    const raw = flow as unknown as Record<string, unknown>;
    raw._panel = { show: (_t: string, body: string, buttons: Btn[]) => { shown.body = body; shown.buttons = buttons; }, hide: () => undefined };
    raw._syncAmbient = () => undefined;
    raw._showCard = (s: { runId: string }) => { runIds.push(s.runId); };
    raw._pool = OutingCardPool.fromJson(JSON.parse(fs.readFileSync(path.join(dataDir, 'outing-cards.json'), 'utf8')) as never);
    raw._box = restrictBoxTable(boxTable);
    flow.setBoxClaimed((seed) => session.hasOutingBoxGrant(seed));
    return { flow, shown, runIds };
}
const board = (flow: OutingFlow): void => (flow as unknown as { _showBoard(): void })._showBoard();

export function createOutingBoxClaimSuite(): TestSuite {
    const suite = new TestSuite('OutingBoxClaim (出巡盲盒入帳)');

    suite.test('本季已領過盲盒的任務：任務板與出發畫面都標示；沒領過的不標', async () => {
        const { session } = await rig();
        const { flow, shown, runIds } = boardRig(session);
        board(flow);
        const tasks = shown.buttons.filter((b) => !b.corner);
        assert.isFalse(tasks.some((b) => b.label.indexOf('盲盒已領') >= 0));
        tasks[0].onClick();
        assert.isFalse(shown.body.indexOf('盲盒已經領過') >= 0, shown.body);
        shown.buttons[0].onClick(); // 派第一位出發，拿這趟真正的種子
        const entry = Object.values(restrictBoxTable(boxTable).kinds)[0].entries[0];
        assert.isTrue(await session.claimOutingBox(entry.type, entry.amount, runIds[0], 'child-a') !== null);
        board(flow);
        const after = shown.buttons.filter((b) => !b.corner);
        assert.isTrue(after[0].label.indexOf('盲盒已領') >= 0, after[0].label);
        assert.isFalse(after.slice(1).some((b) => b.label.indexOf('盲盒已領') >= 0));
        after[0].onClick();
        assert.isTrue(shown.body.indexOf('盲盒已經領過') >= 0, shown.body);
    });

    suite.test('盒表裁減後只剩接得到帳的種類；每個獎項都有 reward-config 套件且種類與數量一致', () => {
        const restricted = restrictBoxTable(boxTable);
        for (const kind of Object.keys(restricted.kinds) as BoxKind[]) {
            assert.isTrue(restricted.kinds[kind].entries.length > 0);
            for (const e of restricted.kinds[kind].entries) {
                assert.isTrue(BOX_CLAIMABLE_TYPES.indexOf(e.type) >= 0, `${kind} 出現不可入帳種類 ${e.type}`);
                const bundle = rewardConfig.bundles.find((b) => b.id === outingBoxBundleId(e.type, e.amount));
                assert.isTrue(!!bundle, `缺套件 ${outingBoxBundleId(e.type, e.amount)}`);
                const eff = bundle!.effects[0] as { kind: string; id?: string; amount: number };
                assert.equals(e.amount, eff.amount);
                const kindOf: Record<string, string> = { gold: 'currency', grain: 'grain', fame: 'boxFame', troops: 'boxTroops', officerExp: 'boxOfficerExp', generalExp: 'boxGeneralExp' };
                assert.equals(kindOf[e.type], eff.kind);
            }
        }
        for (let i = 0; i < 50; i++) {
            for (const kind of Object.keys(restricted.kinds) as BoxKind[]) {
                assert.isTrue(BOX_CLAIMABLE_TYPES.indexOf(rollBox(restricted, kind, 's' + i).type) >= 0);
            }
        }
    });

    suite.test('同季重跑同一趟（同種子）：沒有入帳就不能回報領到東西', async () => {
        const { session, wallet } = await rig();
        assert.equals(120, await session.claimOutingBox('gold', 120, 'm1#season3'));
        const again = await session.claimOutingBox('gold', 120, 'm1#season3');
        assert.equals(-1, again, '回「本季已領過」，不是又領到 120');
        assert.equals(120, wallet.balance('gold'));
    });

    suite.test('開盒黃金：入帳量＝顯示量；同種子連點只入帳一次；換種子再入帳', async () => {
        const { session, wallet } = await rig();
        assert.equals(120, await session.claimOutingBox('gold', 120, 'season1-1save'));
        assert.equals(120, wallet.balance('gold'));
        assert.equals(-1, await session.claimOutingBox('gold', 120, 'season1-1save'));
        assert.equals(-1, await session.claimOutingBox('gold', 120, 'season1-1save'));
        assert.equals(120, wallet.balance('gold'), '連點不重複入帳');
        assert.equals(120, await session.claimOutingBox('gold', 120, 'season1-2save'));
        assert.equals(240, wallet.balance('gold'));
    });

    suite.test('開盒糧草：府庫軍糧增加，回傳實際入帳量；同種子不重複', async () => {
        const { session } = await rig();
        const before = session.creditMilitaryFood(0).value;
        const applied = await session.claimOutingBox('grain', 200, 'season2-1save');
        assert.isTrue(applied !== null && applied > 0 && applied <= 200);
        assert.equals(before + applied!, session.creditMilitaryFood(0).value);
        await session.claimOutingBox('grain', 200, 'season2-1save');
        assert.equals(before + applied!, session.creditMilitaryFood(0).value, '同一次出巡不重複');
    });

    suite.test('名聲：入帳量＝顯示量；連點不重複；滿額只補到上限，滿了回 0', async () => {
        const { session } = await rig();
        const before = session.fame;
        assert.equals(6, await session.claimOutingBox('fame', 6, 'f1', 'child-a'));
        assert.equals(before + 6, session.fame);
        assert.equals(-1, await session.claimOutingBox('fame', 6, 'f1', 'child-a'));
        assert.equals(before + 6, session.fame, '連點不重複');
        session.creditFame(1e9);
        assert.equals(0, session.creditFame(5), '滿額再加回 0');
        assert.equals(0, await session.claimOutingBox('fame', 10, 'f2', 'child-a'), '滿額：入帳 0，顯示也是 0');
    });

    suite.test('兵力：入帳量＝顯示量；連點不重複；接近上限時截斷並回實際量；滿了回 0', async () => {
        const { session } = await rig();
        const troops = () => session.military.cityTroops;
        const cap = session.military.cityTroopsCap;
        session.creditCityTroops(-1e9);
        assert.equals(0, troops());
        assert.equals(150, await session.claimOutingBox('troops', 150, 't1', 'child-a'));
        assert.equals(-1, await session.claimOutingBox('troops', 150, 't1', 'child-a'));
        assert.equals(150, troops(), '連點不重複');
        session.creditCityTroops(cap - 100 - troops());
        assert.equals(100, await session.claimOutingBox('troops', 250, 't2', 'child-a'), '只剩 100 空位：入帳 100，顯示 100');
        assert.equals(cap, troops());
        assert.equals(0, await session.claimOutingBox('troops', 150, 't3', 'child-a'), '滿了入帳 0');
    });

    suite.test('官職經驗：入帳量＝顯示量；連點不重複', async () => {
        const { session } = await rig();
        const before = session.officerState.officerExp;
        assert.equals(100, await session.claimOutingBox('officerExp', 100, 'o1', 'child-a'));
        assert.equals(before + 100, session.officerState.officerExp);
        await session.claimOutingBox('officerExp', 100, 'o1', 'child-a');
        assert.equals(before + 100, session.officerState.officerExp, '連點不重複');
    });

    suite.test('武將經驗：折成生平功業 EP（每 40 折 1）；顯示的就是入帳的 EP；滿 100 回 0；沒有武將 id 失敗', async () => {
        const { session } = await rig();
        const ep = () => session.roster.find((g) => g.id === 'child-a')!.ep as number;
        assert.equals(10, ep());
        assert.equals(3, await session.claimOutingBox('generalExp', 150, 'g1', 'child-a'));
        assert.equals(13, ep());
        assert.equals(-1, await session.claimOutingBox('generalExp', 150, 'g1', 'child-a'));
        assert.equals(13, ep(), '連點不重複');
        session.creditGeneralEp('child-a', 1000);
        assert.equals(100, ep());
        assert.equals(0, await session.claimOutingBox('generalExp', 250, 'g2', 'child-a'), '滿 100 入帳 0');
        assert.equals(null, await session.claimOutingBox('generalExp', 80, 'g3', ''), '沒有武將 id 不入帳');
    });

    suite.test('沒有的套件或沒綁 API 回 null，不入帳', async () => {
        const { session, wallet } = await rig();
        assert.equals(null, await session.claimOutingBox('gold', 999999, 'x'));
        assert.equals(0, wallet.balance('gold'));
        assert.equals(null, await session.claimOutingBox('generalCard', 1, 'y'));
        assert.equals('outing-box:abc', outingBoxGrantKey('abc'));
        const bare = new GameSession();
        assert.equals(null, await bare.claimOutingBox('gold', 120, 'z'));
    });

    suite.test('存檔失敗：入帳後存不進去回 null（呼叫端保留待領）；存檔恢復後同種子重送回同一量、不重複入帳', async () => {
        const { session, wallet } = await rig();
        const good = new PlayerSaveService(new MemoryStorageAdapter());
        session.setSaveService({ save: async () => { throw new Error('disk full'); }, load: async () => null } as never);
        assert.equals(null, await session.claimOutingBox('gold', 120, 'season9-fail'));
        assert.equals(120, wallet.balance('gold'));
        session.setSaveService(good);
        assert.equals(120, await session.claimOutingBox('gold', 120, 'season9-fail'));
        assert.equals(120, wallet.balance('gold'));
    });

    return suite;
}
