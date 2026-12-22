import { assert, TestSuite } from './TestRunner';
import { isPreviewModeOn, isQaWorldMapOpenRequested } from '../assets/scripts/ui/world/WorldMapQaOpen';

export function createWorldMapQaOpenSuite(): TestSuite {
    const suite = new TestSuite('WorldMapQaOpen（?qaWorldMap=1 掛鉤）');

    suite.test('預覽模式＋qaWorldMap=1 才觸發', () => {
        assert.equals(true, isQaWorldMapOpenRequested('?previewMode=1&qaWorldMap=1', null));
        assert.equals(true, isQaWorldMapOpenRequested('?qaWorldMap=1', 'true'));
    });

    suite.test('非預覽模式（正式建置）不觸發，即使網址帶了參數', () => {
        assert.equals(false, isQaWorldMapOpenRequested('?qaWorldMap=1', null));
        assert.equals(false, isQaWorldMapOpenRequested('?qaWorldMap=1', 'false'));
    });

    suite.test('qaWorldMap 值不是 1 不觸發', () => {
        assert.equals(false, isQaWorldMapOpenRequested('?previewMode=1&qaWorldMap=0', null));
        assert.equals(false, isQaWorldMapOpenRequested('?previewMode=1', null));
    });

    suite.test('預覽模式判斷：previewMode 或 PREVIEW_MODE 參數、或 localStorage', () => {
        assert.equals(true, isPreviewModeOn('?PREVIEW_MODE=true', null));
        assert.equals(true, isPreviewModeOn('', 'true'));
        assert.equals(false, isPreviewModeOn('', null));
        assert.equals(false, isPreviewModeOn(null, undefined));
    });

    return suite;
}
