import { TestSuite, assert } from './TestRunner';
import { FATE_LORE_FLAGS, fateLoreBlocked, rewordFateLore } from '../assets/scripts/core/config/FateLoreVisibility';
import { pickLoadingTips } from '../assets/scripts/core/systems/LoadingTips';
import { renderSageRemarkText, SAGE_REMARK_TEMPLATES } from '../assets/scripts/core/systems/SageRemarkTemplates';
import { buildStageAwakenedTexts, buildStageCapRaisedTexts } from '../assets/scripts/ui/core/UIBloodlineMirrorStageResult';
import { bloodlineVignetteViewOf } from '../assets/scripts/ui/core/BloodlineVignetteText';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const read = (rel: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const zh = read('assets/resources/i18n/zh-TW.json');
const tr = (key: string, ...args: string[]): string => {
    const raw = zh[key] ?? key.split('.').reduce((o: any, k) => o?.[k], zh) ?? key;
    return args.reduce((s: string, a, i) => s.split(`{${i}}`).join(a), String(raw));
};

/** 畫面用字不可出現命紋類詞 */
const clean = (texts: unknown, where: string): void => {
    const found = JSON.stringify(texts).match(/命紋|命鏡|命格|命相/);
    assert.isTrue(!found, `${where} 出現 ${found?.[0]}`);
};

export function createFateLoreHiddenSuite(): TestSuite {
    const suite = new TestSuite('FateLoreHidden');

    suite.test('開關預設關閉', () => {
        assert.isFalse(FATE_LORE_FLAGS.visible);
        assert.isTrue(fateLoreBlocked('命紋已顯'));
        assert.equals('此子資質奇特', rewordFateLore('此子命格奇特'));
    });

    suite.test('突破與覺醒結果頁', () => {
        const awakened = buildStageAwakenedTexts(tr, '趙雲', 2);
        const raised = buildStageCapRaisedTexts(tr, '趙雲', 1, 2);
        clean([awakened, raised], '結果頁');
        assert.equals('', awakened.CrestLabel);
        assert.isTrue(awakened.MirrorLabel.length > 0 && raised.StateBadgeLabel.length > 0);
    });

    suite.test('載入提示與大廳過場提示', () => {
        const content = read('assets/resources/ui-spec/content/bloodline-mirror-loading-tips-v1.json');
        for (const owned of [true, false]) {
            for (let i = 0; i < 200; i++) {
                let seed = i + 1;
                const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
                const tips = pickLoadingTips(content, { owned, count: 2, random });
                assert.isTrue(tips.length > 0);
                clean(tips, '提示');
            }
        }
    });

    suite.test('賢者評語每一句', () => {
        for (const sageId of Object.keys(SAGE_REMARK_TEMPLATES)) {
            for (const color of ['blue', 'pink', 'green', 'purple', 'white', 'red'] as const) {
                clean([renderSageRemarkText(sageId, color, null), renderSageRemarkText(sageId, color, '勇')], sageId);
            }
        }
    });

    suite.test('血脈故事格：未解鎖說明與傳聞', () => {
        const view = bloodlineVignetteViewOf({ name: '趙雲', bloodlineRumor: '夢見命紋', storyStripCells: [{ slot: 'origin', text: '出身' }, { slot: 'faith', text: '信念' }] } as any, tr);
        clean(view, '故事格');
    });

    suite.test('新寫的畫面用字不可直接帶命紋類詞（要先接總開關）', () => {
        // 已接開關，或由載入頁（E 線重做中）自行過濾的字串鍵
        const handled = /^(ui\.general\.ultimate\.result\.(awaken|raise)\.(mirror|crest|badge)|ui\.bloodline\.vignette\.locked|fun\.fun02\.zhuge_liang\.toast|bloodline\.mirror\.tip\.|ui\.mingjing\.loading\.title)/;
        const keys: string[] = [];
        const walk = (o: any, prefix: string): void => {
            for (const [k, v] of Object.entries(o)) {
                const key = prefix ? `${prefix}.${k}` : k;
                if (v && typeof v === 'object') walk(v, key);
                else if (/命紋|命鏡|命格|命相/.test(String(v)) && !handled.test(key)) keys.push(key);
            }
        };
        walk(zh, '');
        assert.equals('', keys.join(','));
    });

    return suite;
}
