/**
 * 戰場自己 new 的貼圖／材質／網格離場要銷毀（每打一場多約 3MB，12/27）。引擎資源無法在測試裡實跑，只釘住接線。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const read = (file: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts', file), 'utf8');

export function createBattleAssetReleaseSuite(): TestSuite {
    const suite = new TestSuite('BattleAssetRelease (戰場資源釋放)');

    suite.test('斬擊與箭矢貼圖隨單位渲染器銷毀，之後載到的圖不再建貼圖', () => {
        const renderer = read('battle/views/UnitRenderer.ts');
        assert.isTrue(renderer.includes('this.arrowShots.dispose(); this.slashShots.dispose();'));
        assert.isTrue(renderer.includes('for (const mesh of [this.cubeMesh, this.discMesh, this.ringMesh]) mesh?.destroy();'));
        for (const file of ['battle/views/SlashShotView.ts', 'battle/views/ArrowShotView.ts']) {
            assert.isTrue(read(file).includes('if (this.disposed) return;'), file);
            assert.isTrue(read(file).includes('texture?.destroy();'), file);
            assert.isTrue(read(file).includes('frame.packable = false;'), file);
        }
    });

    suite.test('特效池、棋盤、背景、陰影底在 onDestroy 放掉自建資源', () => {
        assert.isTrue(read('battle/views/effects/BuffGainEffectPool.ts').includes('this.releaseOwned();'));
        assert.equals(5, read('battle/views/BoardRenderer.ts').split('this.ownSceneAsset(material);').length - 1);
        assert.isTrue(read('battle/views/SceneBackground.ts').includes('const meshes = this.ownedMeshes.splice(0);'));
        assert.isTrue(read('ui/components/ShadowBackground.ts').includes('this._releaseShadow();'));
    });

    suite.test('編制頁底圖有人數：最後一張卡銷毀才銷毀貼圖', () => {
        const skin = read('ui/core/PremiumSortieSkin.ts');
        assert.isTrue(skin.includes('if (users > 0) { unitFrameUsers.set(path, users); return; }'));
        assert.isTrue(skin.includes('made.destroy(); texture?.destroy();'));
    });

    return suite;
}
