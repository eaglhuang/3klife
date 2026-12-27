/**
 * BattleBoxSprite.test.ts — 虎符卡單色框改圖集九宮格（第1段）
 * 鎖住：圖檔尺寸、九宮格邊界寫在 meta、卡面接線（圖沒載到退回 Graphics）、膠囊層序在字的下面。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const root = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

function pngSize(rel: string): { w: number; h: number } {
    const buf = fs.readFileSync(path.join(root, rel));
    assert.equals('PNG', buf.subarray(1, 4).toString('ascii'), `${rel} 必須是 PNG`);
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function spriteFrameBorder(rel: string): { t: number; b: number; l: number; r: number } {
    const meta = JSON.parse(read(rel));
    const sf = meta.subMetas.f9941.userData;
    return { t: sf.borderTop, b: sf.borderBottom, l: sf.borderLeft, r: sf.borderRight };
}

export function createBattleBoxSpriteSuite(): TestSuite {
    const suite = new TestSuite('BattleBoxSprite (虎符卡單色框圖集化)');
    const BOX = 'assets/resources/ui/battle-atlas/tally_box_white_9s';
    const CAP = 'assets/resources/ui/battle-atlas/tally_short_capsule';

    suite.test('九宮格白圖與膠囊圖尺寸正確，且 meta 邊界與圖一致', () => {
        assert.equals(16, pngSize(`${BOX}.png`).w);
        assert.equals(16, pngSize(`${BOX}.png`).h);
        assert.equals(40, pngSize(`${CAP}.png`).w);
        assert.equals(28, pngSize(`${CAP}.png`).h);
        assert.equals(JSON.stringify({ t: 5, b: 5, l: 5, r: 5 }), JSON.stringify(spriteFrameBorder(`${BOX}.png.meta`)));
        assert.equals(JSON.stringify({ t: 14, b: 14, l: 14, r: 14 }), JSON.stringify(spriteFrameBorder(`${CAP}.png.meta`)));
    });

    suite.test('兩張圖的 uuid 唯一且 meta 格式為圖片匯入器', () => {
        const a = JSON.parse(read(`${BOX}.png.meta`));
        const b = JSON.parse(read(`${CAP}.png.meta`));
        assert.equals('image', a.importer);
        assert.isFalse(a.uuid === b.uuid, '兩張圖不可共用 uuid');
        assert.isTrue(a.subMetas.f9941.uuid.endsWith('@f9941'));
    });

    suite.test('手機卡面：壓暗底與下方色帶改用 Sprite，圖沒載到仍退回 Graphics 原畫法', () => {
        const src = read('assets/scripts/ui/components/TallyPhoneFace.ts');
        assert.isTrue(src.includes("paintBoxSprite(face, 'PhoneDim'"), '壓暗底要走九宮格');
        assert.isTrue(src.includes("paintBoxSprite(face, 'PhoneBand'"), '色帶要走九宮格');
        assert.isTrue(src.includes('if (!dimDrawn && dimOn)'), '壓暗底沒畫才退回 Graphics');
        assert.isTrue(src.includes('if (!bandDrawn && banded)'), '色帶沒畫才退回 Graphics');
        assert.isTrue(src.includes('roundRect(-size.width / 2 + 3 * u'), 'Graphics 退路的幾何要保留');
        assert.isTrue(src.includes("paintBoxSprite(badge, 'Box'"), '紅標要走九宮格');
        assert.isTrue(src.includes('if (!paintBoxSprite(badge, \'Box\''), '紅標沒畫才退回 Graphics');
    });

    suite.test('手機卡面：色帶位置與原 roundRect 的 y 起點一致（底邊 -h/2+3u）', () => {
        const src = read('assets/scripts/ui/components/TallyPhoneFace.ts');
        assert.isTrue(src.includes('-size.height / 2 + 3 * u + bandH / 2'), '色帶中心 y 必須等於原底邊加半高');
        assert.isTrue(src.includes('0, 0, dimOn, 0)'), '壓暗底中心在卡心');
    });

    suite.test('缺兵膠囊：圖集膠囊疊在字的下面（index 0），寬度加 2px 描邊；退回路徑保留原 Graphics', () => {
        const src = read('assets/scripts/ui/components/TigerTallyComposite.ts');
        assert.isTrue(src.includes("paintBoxSprite(badge, 'Capsule', capsule"), '膠囊要走圖集');
        assert.isTrue(src.includes('badgeW + 2, SHORT_BADGE_SIZE + 2, 0, 0, true, 0'), '外框 = 膠囊寬＋2、高＋2，置中，層序 0');
        assert.isTrue(src.includes("`capsule${badgeW}`"), '退回 Graphics 的幾何鍵保留');
        assert.isFalse(src.includes('CacheMode.CHAR'), '不可用字元圖集');
    });

    suite.test('共用 helper 只在 BattleBoxSprite 內 loadSpriteFrame，且卡面不直接載入圖框', () => {
        const helper = read('assets/scripts/ui/components/BattleBoxSprite.ts');
        assert.isTrue(helper.includes('services().resource.loadSpriteFrame(path)'));
        assert.isTrue(helper.includes('pending.has(path)'), '同一張圖只載一次');
        const phone = read('assets/scripts/ui/components/TallyPhoneFace.ts');
        assert.isFalse(phone.includes('loadSpriteFrame'), '卡面不可自己 loadSpriteFrame');
    });

    return suite;
}
