import { TestSuite, assert } from './TestRunner';
import { actorChatKey, actorHeadPaths, pickActorHeadPath, ACTOR_CHAT_LINE_COUNT } from '../assets/scripts/ui/life/LifeActorHead';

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
    suite.test('台詞鍵在範圍內且連點會換句', () => {
        const keys = new Set<string>();
        for (let i = 0; i < ACTOR_CHAT_LINE_COUNT; i++) keys.add(actorChatKey('liu_bei', i));
        assert.equals(ACTOR_CHAT_LINE_COUNT, keys.size);
    });
    return suite;
}
