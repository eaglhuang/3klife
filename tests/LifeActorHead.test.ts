import { TestSuite, assert } from './TestRunner';
import { actorChatKey, actorHeadPaths, faceCropOf, pickActorHeadPath, pickPortraitPath, pickHeadWithParents, ACTOR_CHAT_LINE_COUNT } from '../assets/scripts/ui/life/LifeActorHead';

export function createLifeActorHeadSuite(): TestSuite {
    const suite = new TestSuite('LifeActorHead (PROG-2-11913)');
    suite.test('Q 頭優先，缺了退立繪頭像，全缺回 null', () => {
        const [q, a] = actorHeadPaths('zhao_yun');
        assert.equals(q, pickActorHeadPath('zhao_yun', () => true));
        assert.equals(a, pickActorHeadPath('zhao_yun', (p) => p === a));
        assert.equals(null, pickActorHeadPath('zhao_yun', () => false));
    });
    suite.test('連字號的武將 id 換成底線才找得到圖檔', () => {
        assert.equals('sprites/generals/avatars/zhang_he_avatar/texture', actorHeadPaths('zhang-he')[1]);
    });
    suite.test('沒頭像的武將改用 Q 版全身圖裁臉', () => {
        const chibi = actorHeadPaths('pan-shu')[2];
        assert.equals(chibi, pickPortraitPath('pan-shu', (p) => p === chibi));
        assert.equals(chibi, pickHeadWithParents('pan-shu', null, (p) => p === chibi).path);
        const c = faceCropOf(chibi, 275, 512)!;
        assert.isTrue(c.y === 0 && c.size === 246 && c.x === 14, JSON.stringify(c));
        assert.equals(null, faceCropOf(actorHeadPaths('pan-shu')[0], 275, 512));
    });
    suite.test('台詞鍵在範圍內且連點會換句', () => {
        const keys = new Set<string>();
        for (let i = 0; i < ACTOR_CHAT_LINE_COUNT; i++) keys.add(actorChatKey('liu_bei', i));
        assert.equals(ACTOR_CHAT_LINE_COUNT, keys.size);
    });
    const has = (ids: string[]) => (p: string): boolean => ids.some((id) => p.includes(`${id}_`));
    const kidOf = { father: 'zhang-fei', mother: 'mi-fu-ren' };
    suite.test('孩子自己沒圖就借父親的臉（borrowed、sourceId 指父親）', () => {
        const r = pickHeadWithParents('zhang-bao', kidOf, has(['zhang_fei']));
        assert.isTrue(r.borrowed, '應為借用');
        assert.equals('zhang-fei', r.sourceId);
        assert.isTrue(r.path !== null && r.path.includes('zhang_fei_'), '圖應是父親的');
    });
    suite.test('父親也沒圖就借母親的臉', () => {
        const r = pickHeadWithParents('zhang-bao', kidOf, has(['mi_fu_ren']));
        assert.isTrue(r.borrowed);
        assert.equals('mi-fu-ren', r.sourceId);
    });
    suite.test('父母都沒圖回 null，不借', () => {
        const r = pickHeadWithParents('zhang-bao', kidOf, () => false);
        assert.equals(null, r.path);
        assert.isTrue(!r.borrowed);
        assert.equals(null, r.sourceId);
    });
    suite.test('孩子本人有圖就用本人，不借', () => {
        const r = pickHeadWithParents('zhang-bao', kidOf, has(['zhang_bao', 'zhang_fei']));
        assert.isTrue(!r.borrowed);
        assert.equals(null, r.sourceId);
        assert.isTrue(r.path !== null && r.path.includes('zhang_bao_'));
    });
    suite.test('一般武將（沒有父母資料）缺圖不借別人的臉', () => {
        const r = pickHeadWithParents('liu-bei', null, has(['zhang_fei']));
        assert.equals(null, r.path);
        assert.isTrue(!r.borrowed);
    });
    return suite;
}
