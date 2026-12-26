// @spec-source → 同一函式重排掉失的三處（首年目標提示、羈絆典禮分鏡、奧義待發光環）
/**
 * 引擎的 scheduleOnce 對「同一個函式仍在排程中（含正在執行）」不會再新增一次，
 * 自己重排自己的鏈會在第二步停住。假時鐘照這個行為。
 */
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EngineLikeClock } from './helpers/engineLikeClock';
import { TestSuite, assert } from './TestRunner';

export function createRescheduleThreeSpotsSuite(): TestSuite {
    const suite = new TestSuite('RescheduleThreeSpots (同一函式重排三處)');

    suite.test('首年目標提示：連排三則都會播出，播完解除播放中', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const clock = new EngineLikeClock();
        const shown: string[] = [];
        const realEvent = services().event;
        Object.defineProperty(services(), 'event', { value: { emit: (_n: string, p: { message: string }) => shown.push(p.message) }, configurable: true });
        try {
            const scene: any = { ...clock.scene, node: { isValid: true }, _year1ToastQueue: [], _year1ToastDraining: false };
            for (const text of ['甲', '乙', '丙']) LobbyScene.prototype._queueYear1Toast.call(scene, text);
            clock.advance(20);
            assert.equals('甲|乙|丙', shown.join('|'));
            assert.isFalse(scene._year1ToastDraining);
        } finally {
            Object.defineProperty(services(), 'event', { value: realEvent, configurable: true });
        }
    });

    suite.test('羈絆典禮：四個分鏡依序播完，最後出藏品', () => {
        const { BondCeremonyView } = require('../assets/scripts/ui/life/cocos/BondCeremonyView');
        const clock = new EngineLikeClock();
        const seen: number[] = [];
        let keepsake = 0;
        const view: any = new BondCeremonyView();
        Object.assign(view, clock.scene, { shots: [{ sec: 1 }, { sec: 1 }, { sec: 1 }, { sec: 1 }], index: 0 });
        view.render = () => seen.push(view.index);
        view.showKeepsake = () => { keepsake += 1; };
        view.scheduleOnce(view.next, 1);
        clock.advance(20);
        assert.equals('1|2|3', seen.join('|'));
        assert.equals(1, keepsake);
    });

    suite.test('奧義待發光環：按鈕晚兩幀才排版好，仍會重試到建出光環', () => {
        const { ActionCommandComposite } = require('../assets/scripts/ui/components/ActionCommandComposite');
        const clock = new EngineLikeClock();
        const halo = { active: false, isValid: true };
        let tries = 0;
        const cmd: any = new ActionCommandComposite();
        Object.assign(cmd, clock.scene);
        cmd._ensureReadyHalo = () => (++tries < 3 ? null : halo);
        cmd._readyPulse = { stop: () => undefined };
        cmd._setReadyPulse(true);
        for (let frame = 0; frame < 5; frame++) clock.advance(0.016);
        assert.equals(3, tries);
        assert.isTrue(halo.active);
        assert.isFalse(cmd._haloRetryScheduled);
    });

    return suite;
}
