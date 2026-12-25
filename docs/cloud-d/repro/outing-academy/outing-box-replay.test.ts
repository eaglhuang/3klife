import { prodWiring } from '../prod-wiring';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { createLocalApi } from '../../../../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../../../../assets/scripts/core/api/localserver/WalletCommands';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { registerOutingBoxEffects } from '../../../../assets/scripts/core/outing/OutingBoxEffects';
import { parseMysteryBoxTable, restrictBoxTable } from '../../../../assets/scripts/core/outing/MysteryBox';
import { OutingCardPool } from '../../../../assets/scripts/core/outing/OutingCardPool';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { normalizeRewardConfig } from '../../../../assets/scripts/shared/reward/RewardConfig';
import { OutingFlow } from '../../../../assets/scripts/ui/outing/OutingFlow';

const data = (f: string): unknown => JSON.parse(fs.readFileSync(path.join(process.cwd() + '/assets/resources/data', f), 'utf8'));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = {};
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}
async function rig() {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ id: 'g1', name: '趙雲', str: 100, lea: 100, int: 100, pol: 100, cha: 100, ep: 10 } as never]));
    session.setSaveService(prodWiring(new PlayerSaveService(new MemoryStorageAdapter())).gateway);
    session.setRandomSource(() => 0.4);
    await session.load();
    const wallet = new FakeWallet();
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()));
    bundle.setWallet(wallet);
    bundle.setItemAuthority(session.itemAuthority());
    bundle.setRewardAuthority(session.rewardAuthority());
    bundle.setRewardConfig(normalizeRewardConfig(data('reward-config.json') as never));
    bundle.registerRewardEffect('grain', (effect) => {
        const { applied } = session.creditMilitaryFood(Math.trunc(Number(effect.amount) || 0));
        return { applied: { ...effect, amount: applied }, trace: [], undo: async () => { session.creditMilitaryFood(-applied); } };
    });
    registerOutingBoxEffects((kind, handler) => bundle.registerRewardEffect(kind, handler), session);
    session.setRewardApi(bundle.api);
    return { session, wallet };
}
interface Btn { label: string; sub?: string; onClick: () => void }
interface Shown { title: string; body: string; buttons: Btn[] }

export function createOutingBoxReplaySuite(): TestSuite {
    const suite = new TestSuite('OutingBoxReplay (同季再跑同一任務，盒子畫面要與入帳一致)');
    suite.test('照按鈕走：任務→滿分→開盒→再看任務板→同一任務→滿分→開盒', async () => {
        const { session, wallet } = await rig();
        const assets = () => JSON.stringify({ gold: wallet.balance('gold'), grain: session.creditMilitaryFood(0).value, fame: session.fame, roster: session.roster });
        for (let season = 0; season < 40; season++) {
            const flow = new OutingFlow({} as never, [{ id: 'g1', name: '趙雲', str: 100, lea: 100, int: 100, cha: 100, pol: 100 }], 'lobby', 'season' + season,
                () => undefined, () => true, (b, seed, actor) => session.claimOutingBox(b.type, b.amount, seed, actor));
            const h = flow as unknown as Record<string, unknown>;
            let now: Shown = { title: '', body: '', buttons: [] };
            h._panel = { show: (title: string, body: string, buttons: Btn[]) => { now = { title, body, buttons }; }, hide: () => undefined };
            h._syncAmbient = () => undefined;
            h._pool = OutingCardPool.fromJson(data('outing-cards.json') as never);
            h._box = restrictBoxTable(parseMysteryBoxTable(data('mystery-box.json')));
            const press = async (b: Btn | undefined): Promise<void> => { assert.isTrue(!!b, '找不到按鈕 @' + now.title); b!.onClick(); await sleep(15); };
            const run = async (): Promise<boolean> => {
                await press(now.buttons[0]); // 第一個任務
                await press(now.buttons[0]); // 推薦武將
                for (let i = 0; i < 20; i++) {
                    if (now.buttons.some((b) => b.label === '看獎勵')) break;
                    const rate = (b: Btn): number => Number(/成功 (\d+)%/.exec(b.sub ?? '')?.[1] ?? -1);
                    await press([...now.buttons].sort((a, b) => rate(b) - rate(a))[0]);
                }
                await press(now.buttons.find((b) => b.label === '看獎勵'));
                return now.body.indexOf('滿分！') >= 0;
            };
            (h._showBoard as () => void).call(flow);
            if (!(await run())) continue;
            const a0 = assets();
            await press(now.buttons[0]);
            const first = now.body;
            assert.isTrue(assets() !== a0, '第一次真的有入帳：' + first);
            await sleep(700);
            await press(now.buttons.find((b) => b.label === '再看任務板'));
            assert.isTrue(await run(), '同一任務再跑仍滿分');
            const a1 = assets();
            await press(now.buttons[0]);
            const honest = now.body.indexOf('沒有入帳') >= 0;
            assert.isTrue(assets() !== a1 || honest, `season${season} 第二趟開盒畫面「${now.body}」，但資產完全沒變；黃金 ${wallet.balance('gold')}`);
            return;
        }
        assert.isTrue(false, '40 季內沒跑出滿分（測試前提不成立）');
    });
    return suite;
}
