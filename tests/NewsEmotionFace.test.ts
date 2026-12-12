/**
 * NewsEmotionFace.test.ts — 日報一行動態：情緒表情、句子標點、說話者與框色（使用者裁示 2026-12-12）
 */
import { assert, TestSuite } from './TestRunner';
import {
    joinNewsClauses, newsEmotionCount, newsFaceIds, newsFaceOf, newsLineText, newsSpeakerFrameColor, resolveNewsSpeaker, validateNewsFaceData,
} from '../assets/scripts/core/systems/NewsEmotionFace';
import { DAILY_NEWS_EMOTION } from '../assets/scripts/core/systems/DailyNewsEngine';

export function createNewsEmotionFaceSuite(): TestSuite {
    const suite = new TestSuite('NewsEmotionFace (日報表情與句子拼接)');

    suite.test('資料自檢沒有問題，情緒至少 8 種、表情至少 12 種', () => {
        assert.equals(0, validateNewsFaceData().length);
        assert.isTrue(newsEmotionCount() >= 8);
        assert.isTrue(newsFaceIds().length >= 12);
    });

    suite.test('使用者指定的八種情緒各有對應表情，彼此不同', () => {
        const ids = ['得意', '開心', '好奇', '生氣', '難過', '害羞', '驚訝', '疲累'].map((e) => newsFaceOf(e).id);
        assert.equals(8, new Set(ids).size);
        assert.equals('smirk', newsFaceOf('得意').id);
        assert.equals(newsFaceOf('生氣').id, newsFaceOf('憤怒').id);
    });

    suite.test('日報引擎產出的每個情緒詞都對得到表情，不落到保底', () => {
        for (const emotion of Object.values(DAILY_NEWS_EMOTION)) assert.isTrue(newsFaceOf(emotion).id !== 'neutral', emotion);
    });

    suite.test('未知情緒先看事件類型預設，再退保底', () => {
        assert.equals('curious', newsFaceOf('別種語言的詞', 'RUMOR').id);
        assert.equals('neutral', newsFaceOf('別種語言的詞').id);
        assert.equals('neutral', newsFaceOf(undefined, 'NOT_A_TYPE').id);
    });

    suite.test('joinNewsClauses：句號後不再接逗號', () => {
        assert.equals('帶回了一壺好酒，街坊都來看。', joinNewsClauses('帶回了一壺好酒。', '街坊都來看'));
        assert.equals('去市場淘寶，帶回了一把舊扇。', joinNewsClauses('去市場淘寶', '帶回了一把舊扇。'));
        assert.equals('甲，乙，丙。', joinNewsClauses('甲，', '乙。', '丙'));
    });

    suite.test('joinNewsClauses：空段略過、驚嘆號保留、全空回空字串', () => {
        assert.equals('取回了 15% 的糧草！', joinNewsClauses('', '取回了 15% 的糧草！'));
        assert.equals('反搶，取回了糧草！', joinNewsClauses('反搶', '取回了糧草！'));
        assert.equals('', joinNewsClauses('', '  ', null, undefined));
    });

    suite.test('newsLineText：名字加冒號，沒有括號情緒詞', () => {
        assert.equals('張飛：去市場淘寶，帶回了一壺好酒。', newsLineText('張飛', '去市場淘寶', '帶回了一壺好酒。'));
        assert.isFalse(newsLineText('市井', '傳開了。', '街坊議論').indexOf('（') >= 0);
        assert.equals('市井：傳開了，街坊議論。', newsLineText('市井', '傳開了。', '街坊議論'));
    });

    suite.test('說話者：查得到武將用武將、查不到（市井、街坊）用市民圖示；框色依性別', () => {
        const lookup = (name: string) => (name === '貂蟬' ? { id: 'diaochan', gender: '女' } : name === '張飛' ? { id: 'zhang-fei', gender: '男' } : null);
        const female = resolveNewsSpeaker('貂蟬', lookup);
        const male = resolveNewsSpeaker('張飛', lookup);
        const town = resolveNewsSpeaker('市井', lookup);
        assert.equals('general', female.kind);
        assert.equals('townsfolk', town.kind);
        assert.equals('townsfolk', resolveNewsSpeaker('街坊').kind);
        const pink = newsSpeakerFrameColor(female);
        const blue = newsSpeakerFrameColor(male);
        assert.isTrue(pink.r > pink.b && blue.b > blue.r, '女粉紅、男淺藍');
        assert.isTrue(newsSpeakerFrameColor(town).r !== pink.r || newsSpeakerFrameColor(town).b !== pink.b);
    });

    return suite;
}
