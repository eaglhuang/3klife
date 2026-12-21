// @spec-source → 總 PM 派工 12/17 15:00：手機直屏自動偵測預設開
import { assert, TestSuite } from './TestRunner';
import { shouldAutoDetect, resolveDeviceOrientation } from '../assets/scripts/ui/core/OrientationManager';
import { OrientationController, type OrientationEnv } from '../assets/scripts/ui/core/OrientationCore';
import type { Orientation } from '../assets/scripts/ui/core/OrientationRegions';

function makeEnv(frame: { width: number; height: number }, device: Orientation | null, pref: string | null): OrientationEnv & { frame: { width: number; height: number }; device: Orientation | null } {
    const env = {
        frame, device,
        getFrame: () => env.frame,
        getSafeInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
        applyDesign: () => { /* 不動引擎 */ },
        loadPref: () => pref,
        savePref: () => { /* 不寫 */ },
        driverLock: () => { /* 不鎖 */ },
        getDeviceOrientation: () => env.device,
        isTextInputFocused: () => false,
    };
    return env as unknown as OrientationEnv & { frame: { width: number; height: number }; device: Orientation | null };
}

export function createOrientationAutoDefaultSuite(): TestSuite {
    const suite = new TestSuite('OrientationAutoDefault (直屏自動偵測預設開)');

    suite.test('網址沒參數、?orient=auto 都開；?orient=off 關；測試鎖 portrait/landscape 不重複啟用', () => {
        assert.isTrue(shouldAutoDetect(''));
        assert.isTrue(shouldAutoDetect('?orient=auto'));
        assert.isTrue(shouldAutoDetect('?x=1'));
        assert.isFalse(shouldAutoDetect('?orient=off'));
        assert.isFalse(shouldAutoDetect('?orient=portrait'));
        assert.isFalse(shouldAutoDetect('?orient=landscape'));
    });

    suite.test('手機直拿＝直屏；轉橫＝橫屏；轉回直屏再變直屏（戰場中轉向也走同一條）', () => {
        const env = makeEnv({ width: 390, height: 844 }, 'portrait', null);
        const c = new OrientationController(env);
        assert.equals('portrait', c.orientation);
        env.frame = { width: 844, height: 390 }; env.device = 'landscape'; c.refresh();
        assert.equals('landscape', c.orientation);
        env.frame = { width: 390, height: 844 }; env.device = 'portrait'; c.refresh();
        assert.equals('portrait', c.orientation);
    });

    suite.test('電腦（螢幕回報橫向）把視窗拉窄到高>寬就判直屏（#5093）；寬>高仍橫屏', () => {
        const c = new OrientationController(makeEnv({ width: 500, height: 900 }, 'landscape', null));
        assert.equals('portrait', c.orientation);
        assert.equals('landscape', new OrientationController(makeEnv({ width: 900, height: 500 }, 'landscape', null)).orientation);
    });

    suite.test('舊存檔／沒偏好＝自動；玩家設定選過橫屏優先於裝置方向；壞值當自動', () => {
        assert.equals('landscape', new OrientationController(makeEnv({ width: 390, height: 844 }, 'portrait', 'landscape')).orientation);
        assert.equals('portrait', new OrientationController(makeEnv({ width: 1920, height: 1080 }, 'landscape', 'portrait')).orientation);
        assert.equals('portrait', new OrientationController(makeEnv({ width: 390, height: 844 }, 'portrait', 'garbage')).orientation);
    });

    suite.test('重新載入：裝置尚未回報方向時看視窗寬高（直窗＝直屏）', () => {
        assert.equals('portrait', new OrientationController(makeEnv({ width: 390, height: 844 }, null, null)).orientation);
        assert.equals('landscape', new OrientationController(makeEnv({ width: 0, height: 0 }, null, null)).orientation);
    });

    suite.test('回歸 PROG-2-12502：桌機（無觸控）螢幕回報直向（headless／旋轉螢幕）不採信，1024×768 橫窗仍是橫屏、不跳遮罩', () => {
        assert.equals(null, resolveDeviceOrientation({ screenType: 'portrait-primary', maxTouchPoints: 0 }));
        assert.equals('landscape', new OrientationController(makeEnv({ width: 1024, height: 768 }, null, null)).orientation);
        assert.equals('landscape', resolveDeviceOrientation({ matchesPortrait: false, maxTouchPoints: 0 }));
    });

    suite.test('桌機螢幕回報橫向＝橫（把視窗拉窄也不跳直屏，沿用既有規則）', () => {
        assert.equals('landscape', resolveDeviceOrientation({ screenType: 'landscape-primary', maxTouchPoints: 0 }));
        assert.equals('landscape', resolveDeviceOrientation({ matchesPortrait: false, maxTouchPoints: 0 }));
    });

    suite.test('手機（有觸控）採信裝置方向：直拿＝直、轉橫＝橫；沒回報＝null（看視窗）', () => {
        assert.equals('portrait', resolveDeviceOrientation({ screenType: 'portrait-primary', maxTouchPoints: 5 }));
        assert.equals('landscape', resolveDeviceOrientation({ screenType: 'landscape-secondary', maxTouchPoints: 5 }));
        assert.equals('portrait', resolveDeviceOrientation({ matchesPortrait: true, maxTouchPoints: 5 }));
        assert.equals(null, resolveDeviceOrientation({ maxTouchPoints: 5 }));
    });

    suite.test('無任何方向資訊＝null，控制器依視窗寬高判定', () => {
        assert.equals(null, resolveDeviceOrientation({ maxTouchPoints: 0 }));
        assert.equals('portrait', new OrientationController(makeEnv({ width: 390, height: 844 }, null, null)).orientation);
    });

    return suite;
}
