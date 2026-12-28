/** 重複卡預設入帳：選了照選擇（和原本一樣）、沒選就關頁也拿得到、不會兩邊都拿。 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { openGame, tick, readData, withFreshSingletons, CostCtx } from './CostCrashRig';

const req = (p: string): any => require(`../assets/scripts/${p}`);
const services = () => req('core/managers/ServiceLoader').services();
const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
type Choose = 'mix' | 'default' | 'close';

async function lobby(c: CostCtx): Promise<any> {
    const l = services();
    l.session = c.session;
    l.createSaveStorageAdapter = () => c.adapter;
    l.bindSaveStorage();
    await c.session.load();
    l.resource.loadJson = async (p: string) => JSON.parse(fs.readFileSync(`assets/resources/${p}.json`, 'utf8'));
    const { LobbyScene } = req('ui/scenes/LobbyScene');
    const scene: any = new LobbyScene();
    const { GachaWalletPort } = req('core/api/localserver/GachaWalletPort');
    l.bindWalletAuthority(new GachaWalletPort(scene._localGachaService));
    return scene;
}

/** 畫面掛載改成只收按鈕處理器 */
function fullRoster(): any[] {
    const all = readData('generals');
    // 三分之一滿五星、三分之一差一張升星
    return (Array.isArray(all) ? all : all.generals).map((g: any, i: number) => ({
        ...g,
        ...(i % 3 === 0 ? { bloodlineUltimate: { ...(g.bloodlineUltimate ?? {}), stageCap: 5 } } : {}),
        ...(i % 3 === 1 ? { bloodlineUltimate: { ...(g.bloodlineUltimate ?? {}), stageCap: 3 }, starUpCards: 1 } : {}),
    }));
}

/** 名冊、結義點、保底與錢包的摘要（戰法是抽到時亂數配的，不比） */
export function stateOf(c: CostCtx): string {
    return JSON.stringify({
        cards: c.session.roster.filter((g: any) => (g.starUpCards ?? 0) > 0 || (g.rebirthCount ?? 1) > 1 || (g.bloodlineUltimate?.stageCap ?? 1) > 1)
            .map((g: any) => `${g.id}:${g.bloodlineUltimate?.stageCap ?? 1}/${g.starUpCards ?? 0}/${g.rebirthCount ?? 1}`).sort(),
        size: c.session.roster.length,
        bond: c.session.bondPoints,
        wallet: c.gacha.getWalletSnapshot(),
        pity: c.session.rewardAuthority().meta().pity,
    });
}

async function start(year: number): Promise<CostCtx> {
    const c = await openGame(null, fullRoster());
    c.gacha.grantCurrency('gems', 100000);
    c.gacha.grantCurrency('gold', 100000);
    Object.defineProperty(c.session, 'currentYear', { get: () => year, configurable: true });
    await c.session.save();
    await tick();
    return c;
}

/** 走大廳本體抽一次；回傳做完（或彈窗開著就關頁）後，重開讀到的那局 */
export async function pull(c: CostCtx, run: string, count: number, choose: Choose, year = 3): Promise<CostCtx> {
    const scene = await lobby(c);
    services().localApi.setRewardHooks?.({ entropy: () => '00'.repeat(32) });
    const all = readData('generals');
    scene._generals = Array.isArray(all) ? all : all.generals;
    await scene._loadGachaMainPools();
    scene._showToast = () => {};
    scene._recruitLineToast = async () => null;
    scene._presentStarUpBatch = async () => {};
    scene._spiritCardForInfusion = async () => null;
    let reached: () => void = () => {};
    const popup = new Promise<void>((done) => { reached = done; });
    scene.askDuplicatePullRoutes = async (cards: any[]) => {
        reached();
        if (choose === 'close') return new Promise(() => {});
        return cards.map((card, i) => {
            const starUp = card.starUp !== null && (choose === 'default' || i % 2 === 0);
            return { id: card.id, route: starUp ? 'starUp' : 'rebirth' };
        });
    };
    const random = Math.random;
    let n = 0;
    Math.random = () => ((n += 0.137) % 1);
    c.session.setRandomSource(Math.random);
    try {
        const done = scene[run](count).then(() => settle()).then(() => scene._routeGachaOwnedDuplicates(Promise.resolve()));
        await (choose === 'close' ? Promise.race([popup, done]) : done);
        await settle();
    } finally { Math.random = random; }
    const again = await openGame(await c.adapter.image());
    Object.defineProperty(again.session, 'currentYear', { get: () => year, configurable: true });
    return again;
}

export async function scenarios(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const [label, run, count] of [['名將十連', '_runLocalGacha', 10], ['紅顏十連', '_runBeautySummon', 10], ['黃金召喚', '_runGoldSummon', 1]] as const) {
        out[`${label}／自己選`] = stateOf(await pull(await start(3), run, count, 'mix'));
        out[`${label}／照預設選`] = stateOf(await pull(await start(3), run, count, 'default'));
        out[`${label}／彈窗中關頁`] = stateOf(await pull(await start(3), run, count, 'close'));
        const closed = await pull(await start(3), run, count, 'close');
        out[`${label}／關頁重開再抽`] = stateOf(await pull(closed, run, count, 'mix'));
        const chosen = await pull(await start(3), run, count, 'default');
        out[`${label}／選完重開再抽`] = stateOf(await pull(chosen, run, count, 'mix'));
    }
    // 紅顏十連券只夠 3 抽：拆成靈玉 7＋券 3 兩次扣款
    const split = async () => {
        const c = await start(3);
        c.gacha.spendCurrency('tickets', c.gacha.getCurrencyAmount('tickets') - 3);
        await c.session.save();
        await tick();
        return c;
    };
    out['券拆兩份／自己選'] = stateOf(await pull(await split(), '_runBeautySummon', 10, 'mix'));
    out['券拆兩份／照預設選'] = stateOf(await pull(await split(), '_runBeautySummon', 10, 'default'));
    out['券拆兩份／彈窗中關頁'] = stateOf(await pull(await split(), '_runBeautySummon', 10, 'close'));
    out['名將十連／第一年自動'] = stateOf(await pull(await start(1), '_runLocalGacha', 10, 'mix', 1));
    return out;
}

export function createDuplicateReserveSuite(): TestSuite {
    const suite = new TestSuite('DuplicateReserve 重複卡預設入帳');
    suite.test('關頁拿得到預設結果，且不重複拿', () => withFreshSingletons(async () => {
        const out = await scenarios();
        for (const label of ['名將十連', '紅顏十連', '黃金召喚']) {
            // 關頁＝照預設選；重開再抽也等於先選預設再抽
            assert.equals(out[`${label}／照預設選`], out[`${label}／彈窗中關頁`], `${label} 關頁`);
            assert.equals(out[`${label}／選完重開再抽`], out[`${label}／關頁重開再抽`], `${label} 再抽`);
        }
        assert.equals(out['券拆兩份／照預設選'], out['券拆兩份／彈窗中關頁'], '券拆兩份 關頁');
    }));
    return suite;
}
