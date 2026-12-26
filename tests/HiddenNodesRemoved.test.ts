import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const read = (p: string): string => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

/** 版面／場景 → 已刪掉、不得再出現的節點名 */
const REMOVED: Record<string, string[]> = {
    'assets/resources/ui-spec/layouts/title-screen.json': ['TitleScreen_span_2', 'TitleScreen_span_5', 'TitleScreen_span_7'],
    'assets/resources/ui-spec/layouts/title-screen.layout.json': ['TitleScreen_span_2', 'TitleScreen_span_5', 'TitleScreen_span_7'],
    'assets/resources/ui-spec/layouts/gacha-ds3.json': ['GachaDs3_div_24', 'GachaDs3_div_25', 'PoolNameStripValue'],
    'assets/resources/ui-spec/layouts/gacha-ds3.layout.json': ['GachaDs3_div_24', 'GachaDs3_div_25', 'PoolNameStripValue'],
    'assets/resources/ui-spec/layouts/action-command-main.json': ['UltimatePopup'],
    'assets/resources/ui-spec/layouts/deploy-panel-main.json': ['InfoRow', 'CostLabel', 'HintLabel'],
};

function sceneNames(p: string): { name: string; parent: string }[] {
    const list = JSON.parse(read(p)) as any[];
    return list.filter((o) => o.__type__ === 'cc.Node')
        .map((o) => ({ name: o._name, parent: o._parent ? list[o._parent.__id__]._name : '' }));
}

export function createHiddenNodesRemovedSuite(): TestSuite {
    const suite = new TestSuite('HiddenNodesRemoved（藏著沒用的舊節點不得長回來）');

    suite.test('版面不再有已刪節點', () => {
        for (const [file, names] of Object.entries(REMOVED)) {
            const text = read(file);
            for (const name of names) assert.notContains(text, `"name": "${name}"`, `${file} 又出現 ${name}`);
        }
    });

    suite.test('大廳場景的武將列表／詳情宿主沒有靜態舊子節點', () => {
        const nodes = sceneNames('assets/scenes/LobbyScene.scene');
        for (const host of ['GeneralListPanel', 'GeneralDetailComposite']) {
            assert.isTrue(nodes.some((n) => n.name === host), `${host} 宿主要保留`);
            assert.equals(0, nodes.filter((n) => n.parent === host).length);
        }
    });

    suite.test('登入場景沒有舊標題，只留可進遊戲的備援開始鈕', () => {
        const names = sceneNames('assets/scenes/LoginScene.scene').map((n) => n.name);
        for (const name of ['Button', 'TitleLabel', 'SubtitleLabel']) assert.isFalse(names.includes(name), name);
        const list = JSON.parse(read('assets/scenes/LoginScene.scene')) as any[];
        const start = list.find((o) => o.__type__ === 'cc.Node' && o._name === 'BtnStart');
        assert.isTrue(!!start, 'BtnStart 備援要在');
        const button = start._components.map((c: any) => list[c.__id__]).find((c: any) => c.__type__ === 'cc.Button');
        assert.equals('onClickStart', list[button.clickEvents[0].__id__].handler);
        const label = list[start._children[0].__id__]._components.map((c: any) => list[c.__id__]).find((c: any) => c.__type__ === 'cc.Label');
        assert.equals('開始遊戲', label._string);
    });

    suite.test('沒人用的啟動底圖 boot-bg.jpg 已刪，建置模板不得再引用', () => {
        assert.isFalse(fs.existsSync(path.resolve(__dirname, '..', 'build-templates/web-desktop/boot-bg.jpg')));
        for (const file of ['index.ejs', 'style.css']) assert.notContains(read(`build-templates/web-desktop/${file}`), 'boot-bg.jpg', file);
    });

    return suite;
}
