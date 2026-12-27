// Dialogs open on the lobby (mission detail, daily supply reward card): an orientation change may apply in place,
// and the hall reloads once they close. Pure gate logic plus a wiring check on the lobby and the screen base.
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { isHallIdle, mayApplyHallOrientation } from '../assets/scripts/ui/core/ScreenOrientationTier';
import { markSelfRedrawing, redrawsOnResize } from '../assets/scripts/ui/core/SelfRedrawingScreens';
import { hostRebuildsInPlace, rebuildOnRotate, type RotatableHost } from '../assets/scripts/ui/core/OrientationSceneReload';

const REDRAWING = new Set(['MissionDetailScreen', 'RewardScreen']);
const redraws = (name: string): boolean => REDRAWING.has(name);

export function createDialogRotateGateSuite(): TestSuite {
    const suite = new TestSuite('DialogRotateGate');
    suite.test('任務詳情開著、會自行重排：轉向就地套用（直橫都放行）', () => {
        assert.isTrue(mayApplyHallOrientation(true, ['LobbyHallHost', 'MissionDetailScreen'], 'portrait', undefined, redraws));
        assert.isTrue(mayApplyHallOrientation(true, ['LobbyHallHost', 'MissionDetailScreen'], 'landscape', undefined, redraws));
    });
    suite.test('補給領獎卡開著、會自行重排：就地套用，且大廳閒置判斷仍為非閒置（關閉前不重載）', () => {
        const names = ['LobbyHallHost', 'RewardScreen'];
        assert.isTrue(mayApplyHallOrientation(true, names, 'portrait', undefined, redraws));
        assert.isFalse(isHallIdle(names));
    });
    suite.test('不會自行重排的彈窗仍擋轉向（舊版面不被套用）', () => {
        assert.isFalse(mayApplyHallOrientation(true, ['LobbyHallHost', 'SomeUnknownDialog'], 'portrait', undefined, redraws));
    });
    suite.test('最上面是不會重排的彈窗時，底下會重排的彈窗不放行（以最上面那頁為準）', () => {
        assert.isFalse(mayApplyHallOrientation(true, ['RewardScreen', 'SomeUnknownDialog'], 'portrait', undefined, redraws));
    });
    suite.test('大廳還沒掛完時，不放行不會重排的彈窗', () => {
        assert.isFalse(mayApplyHallOrientation(false, ['SomeUnknownDialog'], 'portrait', undefined, redraws));
    });
    suite.test('場景接線：大廳閘門把會自行重排的彈窗放進閒置判斷；彈窗基類登記根節點', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const base = readFileSync(join(__dirname, '../assets/scripts/ui/mission/MissionScreenBase.ts'), 'utf8');
        assert.contains(scene, 'if (!child.activeInHierarchy || !redrawsOnResize(child) || redrawing.has(child.name)) continue;');
        assert.contains(scene, 'if (to && this._hallMountsDone && allRedraw) return true;');
        assert.contains(scene, 'return to ? mayApplyHallOrientation(this._hallMountsDone, names, to, undefined, rebuilds) : this._hallMountsDone && isHallIdle(names);');
        assert.contains(base, 'markSelfRedrawing(this.node);');
    });
    suite.test('登記的根節點才算會自行重排；沒登記的（例如一般彈窗）不算', () => {
        const street = {};
        const plainDialog = {};
        assert.isFalse(redrawsOnResize(street));
        markSelfRedrawing(street);
        assert.isTrue(redrawsOnResize(street));
        assert.isFalse(redrawsOnResize(plainDialog));
    });
    suite.test('大街（生活圈）根節點登記為可就地重排：直進大街後轉橫，不被延後', () => {
        const life = readFileSync(join(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.contains(life, 'markSelfRedrawing(root, () => !streetHoldsRotation(this.node.children));');
        assert.contains(life, 'this.h = cs.height;');
    });
    suite.test('新手引導框：在大廳開著時可就地重建；未開著或未設定就不重建', () => {
        assert.isTrue(hostRebuildsInPlace(true, true, true));
        assert.isFalse(hostRebuildsInPlace(true, false, true));
        assert.isFalse(hostRebuildsInPlace(true, true, false));
    });
    suite.test('場景接線：引導框掛上後設為就地重建，重建完以目前步驟重套（不重置、不跳步）', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const panels = readFileSync(join(__dirname, '../assets/scripts/ui/core/LobbyOpeningPanels.ts'), 'utf8');
        assert.contains(scene, 'rebuildOnRotate(panels.onboardingHost?.node.getComponent(UIScreenPreviewHost), () => { this._getOpeningPanels().refreshOnboarding(); });');
        assert.contains(panels, 'public get onboardingHost(): LobbyOpeningPanelHost | null {');
    });
    suite.test('rebuilt tutorial keeps the mount handler that rebinds its next button, then redraws the step', () => {
        const calls: string[] = [];
        const host: RotatableHost = { rebuildWhileVisible: false, onOrientationRebuilt: () => { calls.push('rebind'); } };
        rebuildOnRotate(host, () => { calls.push('refresh'); });
        assert.isTrue(host.rebuildWhileVisible);
        host.onOrientationRebuilt!('onboarding-tutorial-screen', 'landscape');
        host.onOrientationRebuilt!('onboarding-tutorial-screen', 'portrait');
        assert.equals('rebind,refresh,rebind,refresh', calls.join(','));
    });

    suite.test('the next button can still be pressed after a rebuild', () => {
        let step = 1;
        // The rebuild replaces the button, so it has no handler until the mount's rotation callback binds it again
        let press: (() => void) | null = () => { step++; };
        const bind = () => { press = () => { step++; }; };
        const host: RotatableHost = { rebuildWhileVisible: false, onOrientationRebuilt: bind };
        rebuildOnRotate(host, () => undefined);
        const pressCurrent = () => { press?.(); };
        for (const orientation of ['landscape', 'portrait'] as const) {
            press = null;
            host.onOrientationRebuilt!('onboarding-tutorial-screen', orientation);
            pressCurrent();
        }
        assert.equals(3, step);
    });

    return suite;
}
