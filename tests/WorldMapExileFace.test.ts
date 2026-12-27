// 流亡君主小頭像第一次畫時貼圖還沒載到：refreshFaces 要補上，clearFaces 要拿掉
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function createWorldMapExileFaceSuite(): TestSuite {
    const suite = new TestSuite('大地圖流亡頭像');
    suite.test('頭像晚到會補上，清臉時一起拿掉', () => {
        const { WorldMapCityLayer } = require('../assets/scripts/ui/world/WorldMapCityLayer');
        // 只驗這兩個方法，不建整個圖層
        const layer: any = Object.create(WorldMapCityLayer.prototype);
        const holder = { spriteFrame: null as unknown };
        const idle = { spriteFrame: null as unknown };
        let frame: unknown = null;
        Object.assign(layer, {
            _provinces: [],
            _exileNodes: [
                { node: { active: true }, face: holder, nationId: 'wu' },
                { node: { active: false }, face: idle, nationId: 'shu' },
            ],
            _faceSource: () => frame,
        });
        layer.refreshFaces();
        assert.isTrue(holder.spriteFrame === null, '還沒載到');
        frame = {};
        layer.refreshFaces();
        assert.isTrue(holder.spriteFrame === frame, '載到後補上');
        assert.isTrue(idle.spriteFrame === null, '沒顯示的標記不載');
        layer.clearFaces();
        assert.isTrue(holder.spriteFrame === null, '釋放貼圖前拿掉');
    });
    return suite;
}
