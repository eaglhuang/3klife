import { TestSuite, assert } from './TestRunner';

/** 看不見的大廳宿主停畫（假引擎：只驗透明度切換與恢復，不代表真 Cocos 繪製次數） */
export function createCoveredHostsVeilSuite(): TestSuite {
    const suite = new TestSuite('CoveredHostsVeil');
    const NAMES = ['CityHubHost', 'LeadSelectHost', 'DeckSelectHost'];

    function setup() {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const make = (name: string, index: number) => {
            let veil: { opacity: number } | null = null;
            return {
                name, active: true, index,
                getComponent: () => veil, addComponent: () => (veil = { opacity: 255 }),
                getSiblingIndex(this: { index: number }) { return this.index; },
                on: () => undefined,
                get opacity() { return veil?.opacity ?? 255; },
            };
        };
        const nodes = [make('CityHubHost', 1), make('LeadSelectHost', 2), make('DeckSelectHost', 3), make('LobbyHallHost', 4)];
        const scene = Object.create(LobbyScene.prototype) as any;
        Object.defineProperty(scene, 'node', { value: { getChildByName: (n: string) => nodes.find((x) => x.name === n) ?? null } });
        scene._watchedPanelNodes = new Set();
        const hall = nodes[3];
        const shown = () => NAMES.map((n) => nodes.find((x) => x.name === n)!.opacity).join();
        return { scene, hall, nodes, shown };
    }

    suite.test('大堂蓋住就停畫；大堂收起全部恢復', () => {
        const { scene, hall, shown } = setup();
        scene._syncCoveredHosts(false);
        assert.equals(shown(), '0,0,0');
        hall.active = false;
        scene._syncCoveredHosts(false);
        assert.equals(shown(), '255,255,255');
    });

    suite.test('子頁開著停畫（大堂同時透明）；最上層關掉就照現況恢復', () => {
        const { scene, hall, shown } = setup();
        hall.active = false;
        scene._syncCoveredHosts(true);
        scene._syncCoveredHosts(true); // 連開兩頁
        assert.equals(shown(), '0,0,0');
        scene._syncCoveredHosts(false);
        assert.equals(shown(), '255,255,255');
    });

    suite.test('宿主被拉到大堂上面就照畫；大堂透明時不算蓋住', () => {
        const { scene, hall, nodes, shown } = setup();
        nodes[1].index = 9;
        scene._syncCoveredHosts(false);
        assert.equals(shown(), '0,255,0');
        hall.addComponent().opacity = 0;
        scene._syncCoveredHosts(false);
        assert.equals(shown(), '255,255,255');
    });

    return suite;
}
