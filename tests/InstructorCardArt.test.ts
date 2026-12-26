/**
 * InstructorCardArt — 學府教官卡十連載圖對照（純模型測試）
 * 對照表：assets/resources/data/instructor-card-art-map.json
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    instructorArtGeneralIdOf,
    isInstructorCardId,
    type InstructorCardArtEntry,
} from '../assets/scripts/core/systems/InstructorCardArt';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

export function createInstructorCardArtSuite(): TestSuite {
    const suite = new TestSuite('InstructorCardArt 教官卡十連載圖對照');
    const cards: any[] = readJson('assets/resources/data/academy-support-cards.json').cards;
    const map: { entries: Array<InstructorCardArtEntry & { artFile: string | null; kind: string }> } =
        readJson('assets/resources/data/instructor-card-art-map.json');
    const entries = map.entries;

    suite.test('對照表涵蓋教官卡表的每一張卡，且不多不少', () => {
        assert.equals(cards.length, entries.length, '筆數與教官卡表相同');
        for (const card of cards) {
            assert.isTrue(entries.some((e) => e.cardId === card.cardId), `缺少 ${card.cardId}`);
        }
    });

    suite.test('有對應武將的卡與教官卡表 projectionOf 一致；sage 類保留剪影', () => {
        for (const card of cards) {
            const entry = entries.find((e) => e.cardId === card.cardId)!;
            // 司馬徽沒有投影本尊，但圖庫有本人頭像（1226 總PM 指定接上）
            const expected = card.cardId === 'SUP_SIMA_HUI' ? 'sima-hui' : card.projectionOf ?? null;
            assert.equals(expected, entry.generalId, `${card.cardId} 對應武將`);
            if (card.kind === 'sage' && !card.projectionOf && card.cardId !== 'SUP_SIMA_HUI') {
                assert.equals(null, entry.artFile, `${card.cardId} 應保留剪影`);
            }
        }
    });

    suite.test('每個有對應武將的卡，引擎內頭像檔都存在', () => {
        const withArt = entries.filter((e) => e.generalId);
        assert.equals(17, withArt.length, '17 張可配圖');
        for (const e of withArt) {
            assert.isTrue(!!e.artFile, `${e.cardId} 缺 artFile`);
            const file = path.join(ROOT, 'assets/resources', `${e.artFile}.png`);
            assert.isTrue(fs.existsSync(file), `${e.cardId} 檔案不存在：${file}`);
        }
    });

    suite.test('教官卡 id 判斷：SUP_ 開頭才是教官卡', () => {
        assert.isTrue(isInstructorCardId('SUP_ZHAO_YUN'), 'SUP_ZHAO_YUN');
        assert.isFalse(isInstructorCardId('zhao-yun'), '一般武將 id');
        assert.isFalse(isInstructorCardId('sup_zhao_yun'), '小寫不算');
    });

    suite.test('解析：有對應武將的教官卡換成武將 id（含別名）', () => {
        assert.equals('zhao-yun', instructorArtGeneralIdOf('SUP_ZHAO_YUN', entries), '趙雲·全勤獎');
        assert.equals('zhen-ji', instructorArtGeneralIdOf('SUP_ZHEN_MI', entries), '甄宓·洛神 → 甄姬圖');
        assert.equals('cai-yan', instructorArtGeneralIdOf('SUP_CAI_WENJI', entries), '蔡文姬 → 引擎頭像 id');
    });

    suite.test('解析：sage 類與表外的教官卡回原 id（走剪影）', () => {
        assert.equals('sima-hui', instructorArtGeneralIdOf('SUP_SIMA_HUI', entries), '司馬徽接上既有頭像（1226 總PM）');
        assert.equals('SUP_UNKNOWN', instructorArtGeneralIdOf('SUP_UNKNOWN', entries), '表外不猜');
    });

    suite.test('解析：一般武將原樣回傳，不受對照表影響', () => {
        assert.equals('zhao-yun', instructorArtGeneralIdOf('zhao-yun', entries), '一般武將 id');
        assert.equals('zhen-mi', instructorArtGeneralIdOf('zhen-mi', entries), '舊別名不經對照表');
        assert.equals('zhao-yun', instructorArtGeneralIdOf('zhao-yun', []), '空表也原樣');
    });

    return suite;
}
