import { TestSuite, assert } from './TestRunner';

/** 開場結束拆掉開場專用宿主（假引擎：只驗銷毀與欄位清空，不代表真 Cocos 記憶體） */
export function createOpeningHostsDisposeSuite(): TestSuite {
    const suite = new TestSuite('OpeningHostsDispose');

    suite.test('四個開場宿主都銷毀、欄位清空、停掉長卷計時', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype) as any;
        const dead: string[] = [];
        const host = (name: string) => ({ node: { isValid: true, destroy: () => dead.push(name) } });
        let unscheduled = 0, released = 0;
        scene.unschedule = () => { unscheduled++; };
        scene._releaseShowcaseArt = () => { released++; };
        scene._tickIntro = () => undefined;
        scene._introHost = host('intro');
        scene._showcaseHost = host('showcase');
        scene._destinyPoolHost = host('destiny');
        scene._youthPickHost = host('youth');
        scene._destinyPoolHostLoad = Promise.resolve();
        scene._disposeOpeningHosts();
        assert.equals(dead.join(), 'intro,showcase,destiny,youth');
        assert.equals(released, 1);
        assert.equals(unscheduled, 1);
        assert.isTrue(!scene._introHost && !scene._showcaseHost && !scene._destinyPoolHost && !scene._youthPickHost && !scene._destinyPoolHostLoad);
        scene._disposeOpeningHosts(); // 再呼叫一次不出錯
        assert.equals(dead.length, 4);
    });

    return suite;
}
