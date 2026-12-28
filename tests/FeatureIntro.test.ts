import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { featureIntroEnabled, featureIntroPending, resetFeatureIntroSeen, takeFeatureIntro } from '../assets/scripts/core/systems/FeatureIntro';

const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', p), 'utf8');

export function createFeatureIntroSuite(): TestSuite {
    const suite = new TestSuite('FeatureIntro 功能開放引導');

    suite.test('只有預覽版帶 ?featureIntro=1 才開', () => {
        assert.equals(false, featureIntroEnabled(true, ''));
        assert.equals(false, featureIntroEnabled(false, '?featureIntro=1'));
        assert.equals(true, featureIntroEnabled(true, '?featureIntro=1'));
    });

    suite.test('第一次打開說一次，之後不再出現；關著時什麼都不記', () => {
        resetFeatureIntroSeen();
        assert.equals(false, takeFeatureIntro(false, 'granary'));
        assert.equals(true, featureIntroPending(true, 'granary'));
        assert.equals(true, takeFeatureIntro(true, 'granary'));
        assert.equals(false, takeFeatureIntro(true, 'granary'));
        assert.equals(false, featureIntroPending(true, 'granary'));
        assert.equals(true, featureIntroPending(true, 'intel'));
        resetFeatureIntroSeen();
    });

    suite.test('四個入口都有接上', () => {
        const scene = read('life/cocos/LifeProtoScene.ts');
        assert.isTrue(/featureIntroOpened\('granary'\)/.test(scene));
        assert.isTrue(/featureIntroOpened\('figure_story'\)/.test(scene));
        assert.isTrue(/featureIntroOpened\('intel'\)/.test(read('coreux/DiplomacyPage.ts')));
        assert.isTrue(/featureIntroOpened\('sworn'\)/.test(read('scenes/LobbyScene.ts')));
    });

    return suite;
}
