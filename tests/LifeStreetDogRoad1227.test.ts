/** 大黃犬站石板路：直版不站客棧水池那一列（直 390x844、橫 844x390） */
import { TestSuite, assert } from './TestRunner';
import { DOG_ROAD_TOP_PORTRAIT, dogRoadFilter, roadSpots, splitCrowdSpots } from '../assets/scripts/ui/life/StreetCrowdPlacement';
import { longStreetFit } from '../assets/scripts/ui/life/LifeStreetStyle';

export function createLifeStreetDogRoad1227Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetDogRoad1227（大黃犬站石板路）');

    suite.test('直版：路人街坊可用水池列，狗往下找石板路；橫版照舊', () => {
        const worldW = 844 * (2048 / 768);
        const fit = longStreetFit(worldW, 844);
        const all = roadSpots(true, worldW, 844);
        const part = splitCrowdSpots(all, 0, 2, dogRoadFilter(true, worldW, 844));
        assert.isTrue(!!part.dog && part.dog.y <= fit.y + DOG_ROAD_TOP_PORTRAIT * fit.k);
        assert.equals(all.length - 1, part.passerby.length);

        const wide = roadSpots(false, 844, 390);
        assert.equals(wide[2], splitCrowdSpots(wide, 2, 2, dogRoadFilter(false, 844, 390)).dog);
    });

    return suite;
}
