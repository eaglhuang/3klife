/**
 * 版面載入途中方向改變的競態（UIScreenPreviewHost 掛載後呼叫 remountIfOrientationMoved）：
 * 上一頁（戰場）把方向鎖橫、載入途中才解鎖時，直拿手機要補掛直式版面。
 */
import { assert, TestSuite } from './TestRunner';
import { OrientationController } from '../assets/scripts/ui/core/OrientationCore';
import { pickLayoutId, remountIfOrientationMoved } from '../assets/scripts/ui/core/OrientationRegions';

const SCREEN = { layout: 'academy-interrupt-main', layoutPortrait: 'academy-interrupt-main.portrait' };

/** 直拿手機；方向管理器上還留著前一頁（戰場）的橫屏鎖 */
function lockedController(): OrientationController {
    const mgr = new OrientationController({
        getFrame: () => ({ width: 412, height: 892 }),
        getSafeInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
        applyDesign: () => undefined,
        loadPref: () => null,
        savePref: () => undefined,
        driverLock: () => undefined,
    });
    mgr.pushLock('battle', 'landscape');
    return mgr;
}

async function mount(unlockWhileLoading: boolean, hasVariant: boolean): Promise<string[]> {
    const mgr = lockedController();
    const loaded: string[] = [];
    const load = async (): Promise<void> => {
        const used = mgr.orientation;
        loaded.push(pickLayoutId(SCREEN, used));
        if (unlockWhileLoading) mgr.popLock('battle');
        await remountIfOrientationMoved(used, hasVariant, () => mgr.orientation, load);
    };
    await load();
    return loaded;
}

export function createOrientationRemountAfterLoadSuite(): TestSuite {
    const suite = new TestSuite('OrientationRemountAfterLoad');

    suite.test('前一頁是橫式設定、載入途中解鎖：最後掛上直式版面（只補一次）', async () => {
        assert.equals(`${SCREEN.layout},${SCREEN.layoutPortrait}`, (await mount(true, true)).join());
    });

    suite.test('方向沒變、或畫面沒有直式變體：只載一次', async () => {
        assert.equals(SCREEN.layout, (await mount(false, true)).join());
        assert.equals(SCREEN.layout, (await mount(true, false)).join());
    });

    return suite;
}
