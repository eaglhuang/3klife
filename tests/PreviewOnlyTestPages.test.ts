import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { previewOnlySearch } from '../assets/scripts/core/systems/PreviewUrl';
import { instructorGachaTestEnabled } from '../assets/scripts/core/gacha/InstructorGachaScreen';
import { instructorRatePageEnabled } from '../assets/scripts/core/gacha/InstructorRatePage';
import { instructorAlbumDemoEnabled, instructorAlbumEnabled } from '../assets/scripts/ui/coreux/AlbumPage';

const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', p), 'utf8');

export function createPreviewOnlyTestPagesSuite(): TestSuite {
    const suite = new TestSuite('PreviewOnlyTestPages 測試頁只限預覽版');

    suite.test('打包版帶參數等於沒帶', () => {
        const q = '?instructorGachaTest=1&instructorRatePage=1&instructorAlbumDemo=1';
        assert.equals('', previewOnlySearch(false, q));
        assert.equals(false, instructorGachaTestEnabled(previewOnlySearch(false, q)));
        assert.equals(false, instructorRatePageEnabled(previewOnlySearch(false, q)));
        assert.equals(true, instructorGachaTestEnabled(previewOnlySearch(true, q)));
        assert.equals(true, instructorRatePageEnabled(previewOnlySearch(true, q)));
        assert.equals(false, instructorAlbumDemoEnabled('?instructorAlbumDemo=1', false));
        assert.equals(false, instructorAlbumEnabled('?instructorAlbumDemo=1', false));
        assert.equals(true, instructorAlbumEnabled('?instructorAlbumDemo=1', true));
    });

    suite.test('instructorAlbum=1 照舊兩種版本都有效', () => {
        assert.equals(true, instructorAlbumEnabled('?instructorAlbum=1', false));
    });

    suite.test('大廳與大地圖的呼叫端都有擋', () => {
        const lobby = read('ui/scenes/LobbyScene.ts');
        assert.isTrue(/instructorRatePageEnabled\(previewOnlySearch\(PREVIEW,/.test(lobby));
        assert.isTrue(/getSearch: \(\) => previewOnlySearch\(PREVIEW,[\s\S]{0,120}return this\._instructorGacha;/.test(lobby));
        assert.isFalse(/getStored:/.test(lobby), '大廳沒有把瀏覽器存的旗標傳進抽卡');
        assert.equals(2, (lobby.match(/instructorAlbum(Demo)?Enabled\([^;]*PREVIEW\)/g) ?? []).length);
        assert.isTrue(/worldMapDemo=1\(&\|\$\)\/\.test\(previewOnlySearch\(PREVIEW,/.test(read('ui/world/WorldMapEntry.ts')));
    });

    return suite;
}
