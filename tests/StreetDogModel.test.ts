// @spec-source → 派工單 2026-12-27：大黃犬上街（晃一晃＋叫一聲，大小不大於武將頭）
import { TestSuite, assert } from './TestRunner';
import {
    STREET_DOG_BARK_KEY, STREET_DOG_BUBBLE_SEC, STREET_DOG_WAG_SEC, StreetDogState,
    streetDogBark, streetDogHeight, streetDogWidth,
} from '../assets/scripts/ui/life/StreetDogModel';

export function createStreetDogModelSuite(): TestSuite {
    const suite = new TestSuite('StreetDogModel（大黃犬上街）');

    suite.test('大小不大於武將頭，比例同素材（384 x 512）', () => {
        for (const d of [48, 96, 120, 200]) assert.isTrue(streetDogHeight(d) <= d);
        assert.equals(81, streetDogHeight(90));
        assert.equals(61, streetDogWidth(81));
    });

    suite.test('叫聲走 i18n 鍵；沒譯文（回傳鍵本身）就不出字', () => {
        assert.equals('汪！', streetDogBark((k) => (k === STREET_DOG_BARK_KEY ? '汪！' : k)) ?? '');
        assert.isTrue(streetDogBark((k) => k) === null);
    });

    suite.test('點了晃一晃、泡泡一起開，時間到就停', () => {
        const dog = new StreetDogState();
        assert.isFalse(dog.bubbleOn());
        assert.equals(0, dog.angle());
        dog.tap();
        assert.isTrue(dog.bubbleOn());
        dog.tick(STREET_DOG_WAG_SEC / 4);
        assert.isTrue(Math.abs(dog.angle()) > 0);
        dog.tick(STREET_DOG_WAG_SEC);
        assert.equals(0, dog.angle());
        assert.isTrue(dog.bubbleOn());
        dog.tick(STREET_DOG_BUBBLE_SEC);
        assert.isFalse(dog.bubbleOn());
    });

    return suite;
}
