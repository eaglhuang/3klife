/** MountCaravanCharge.test.ts — ?mount=1 商隊買馬：任一寫檔點被關掉，不可只扣黃金沒拿到馬。 */
import { TestSuite } from './TestRunner';
import { CostCtx, CostRow, costSuite, tick } from './CostCrashRig';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';

declare const require: (id: string) => any;
const req = (path: string): any => require(`../assets/scripts/${path}`);

async function wire(c: CostCtx): Promise<any> {
    const l = req('core/managers/ServiceLoader').services();
    l.session = c.session;
    l.createSaveStorageAdapter = () => c.adapter;
    l.bindSaveStorage();
    await c.session.load();
    const { GachaWalletPort } = req('core/api/localserver/GachaWalletPort');
    l.bindWalletAuthority(new GachaWalletPort(c.gacha));
    return l;
}

/** 開關只在這一列裡開，跑完放回 */
async function withMount<T>(run: () => T | Promise<T>): Promise<T> {
    const g = globalThis as { location?: unknown };
    const before = g.location;
    setPreviewUrlSwitches(true);
    g.location = { search: '?mount=1' };
    try {
        return await run();
    } finally {
        setPreviewUrlSwitches(false);
        g.location = before;
    }
}

function offerOf(c: CostCtx): any {
    (c.session as any)._offerMount('caravan');
    return c.session.peekMountNotice(true);
}

const row: CostRow = {
    name: '商隊買馬（MountCards 買下）',
    arrange: (c) => withMount(() => {
        c.gacha.grantCurrency('gold', 200000);
        req('core/systems/mount/MountStable').setMountState(null);
        const inner = c.session as any;
        for (let n = 0; n < 400 && !offerOf(c); n++) inner._clock.advanceSeason();
    }),
    act: (c) => withMount(async () => {
        await wire(c);
        const notice = offerOf(c);
        if (!notice) return;
        c.session.dropMountNotice(notice);
        await req('ui/general-detail/MountCards').acceptMountCard(notice);
        await tick();
    }),
    cost: (c) => c.gold.gold(),
    effect: (c) => (c.session as any)._saveExtra.mounts?.filter((m: any) => m.id.includes('caravan')).length ?? 0,
};

export function createMountCaravanChargeSuite(): TestSuite {
    return costSuite('MountCaravanCharge', [row]);
}
