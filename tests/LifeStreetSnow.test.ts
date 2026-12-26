// 冬季大街不畫屋頂白色佔位塊（1226：畫面上是一條條白橫槓）；飄雪與色調照舊。
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

export function createLifeStreetSnowSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSnow (冬季大街不產生佔位塊)');
    const root = path.join(__dirname, '..');

    suite.test('雪層不塞任何色塊（原始碼守衛）；雪層本身與冬季疊層、飄雪、色調仍在', () => {
        const src = fs.readFileSync(path.join(root, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isFalse(/snowBoxes/.test(src));
        assert.isFalse(/makeBox\(\s*this\.snowLayer/.test(src), '冬季不可再產生佔位塊');
        assert.isTrue(src.includes('overlay_winter_snow: this.snowLayer'), '之後有雪景圖仍掛得上');
        const table = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/life-lighting.json'), 'utf8'));
        const winter = JSON.stringify(table);
        assert.isTrue(winter.includes('particles_winter') && winter.includes('overlay_winter_snow'));
    });

    return suite;
}
