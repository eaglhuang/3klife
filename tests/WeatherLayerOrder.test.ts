// 圖層順序：大街店招在夜色之上；大廳頂列、底欄、返回在天氣粒子之上
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { moveAbove, moveBelow } from '../assets/scripts/ui/core/SiblingOrder';

class Fake {
    constructor(readonly name: string, readonly parent: Fake[]) {}
    getSiblingIndex(): number { return this.parent.indexOf(this); }
    // 同 Cocos：先抽出自己，再插到指定位置
    setSiblingIndex(index: number): void {
        this.parent.splice(this.getSiblingIndex(), 1);
        this.parent.splice(index, 0, this);
    }
}

function family(...names: string[]): { list: Fake[]; get: (n: string) => Fake; order: () => string } {
    const list: Fake[] = [];
    names.forEach((n) => list.push(new Fake(n, list)));
    return { list, get: (n) => list.find((x) => x.name === n)!, order: () => list.map((x) => x.name).join(',') };
}

export function createWeatherLayerOrderSuite(): TestSuite {
    const suite = new TestSuite('WeatherLayerOrder');
    const source = (p: string): string => readFileSync(join(__dirname, '../assets/scripts', p), 'utf8');

    suite.test('大街：店招移到夜色之上，其他層相對順序不變；重複做不再變', () => {
        const f = family('Art', 'Names', 'Signs', 'Actors', 'Tint');
        moveAbove(f.get('Signs'), f.get('Tint'));
        assert.equals('Art,Names,Actors,Tint,Signs', f.order());
        moveAbove(f.get('Signs'), f.get('Tint'));
        assert.equals('Art,Names,Actors,Tint,Signs', f.order());
    });

    suite.test('大廳：頂列移到底欄正下方，天氣層在頂列、底欄、返回之下；重複做不再變', () => {
        const f = family('bg', 'night', 'topbar', 'bubble', 'crowd', 'weather', 'dock', 'back');
        moveBelow(f.get('topbar'), f.get('dock'));
        assert.equals('bg,night,bubble,crowd,weather,topbar,dock,back', f.order());
        moveBelow(f.get('topbar'), f.get('dock'));
        assert.equals('bg,night,bubble,crowd,weather,topbar,dock,back', f.order());
    });

    suite.test('缺節點或不同父節點不動', () => {
        const f = family('a', 'b');
        moveAbove(f.get('a'), null);
        moveBelow(f.get('b'), family('x').get('x'));
        assert.equals('a,b', f.order());
    });

    suite.test('接線：招牌排在夜色之上；大廳插完粒子與人群層就把頂列移上來', () => {
        const street = source('ui/life/cocos/LifeProtoScene.ts');
        const made = street.indexOf('this.timeTint = new LifeTimeTint(');
        assert.isTrue(made > 0 && street.indexOf("moveAbove(this.worldNode.getChildByName('BuildingSigns'), this.worldNode.getChildByName('TimeTint'))") > made);
        assert.contains(source('ui/life/cocos/LifeTimeTint.ts'), "makeBox(parent, 'TimeTint'");
        assert.contains(source('ui/life/cocos/BuildingSignsPanel.ts'), "'BuildingSigns'");
        const binder = source('ui/core/LobbyHallScreenBinder.ts');
        assert.contains(binder, "moveBelow(findUcufNode(this._screenRoot, 'lobby-hall-screen.topbar'), findUcufNode(this._screenRoot, 'lobby-hall-screen.dock'));");
        assert.contains(binder, 'this._insertAfterAnchor(node);\n        return node.addComponent(AmbientWeatherLayer);'.split('\n')[0]);
    });

    return suite;
}
