/**
 * NpcDialogueServiceEndpoint — NPC 台詞服務端點決定（新手缺口 17）
 *
 * 鎖住：公開版（非本機、未指定 npcBrain）不連 127.0.0.1:8765，直接失敗走內建台詞；
 * 本機開發頁面或明確指定 ?npcBrain= 才使用端點。
 */
import { assert, TestSuite } from './TestRunner';
import {
    LOCAL_NPC_BRAIN_BASE_URL,
    NpcDialogueService,
    resolveNpcBrainBaseUrl,
} from '../assets/scripts/core/services/NpcDialogueService';

export function createNpcDialogueServiceEndpointSuite(): TestSuite {
    const suite = new TestSuite('NpcDialogueServiceEndpoint (NPC 台詞服務端點 缺口17)');

    suite.test('公開版網域不設端點（null）', () => {
        assert.equals(null, resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', search: '' }));
        assert.equals(null, resolveNpcBrainBaseUrl({ hostname: 'example.com', search: '?lifeProto=open' }));
    });

    suite.test('本機開發頁面使用內建本機端點', () => {
        assert.equals(LOCAL_NPC_BRAIN_BASE_URL, resolveNpcBrainBaseUrl({ hostname: 'localhost', search: '' }));
        assert.equals(LOCAL_NPC_BRAIN_BASE_URL, resolveNpcBrainBaseUrl({ hostname: '127.0.0.1', search: '' }));
        assert.equals(LOCAL_NPC_BRAIN_BASE_URL, resolveNpcBrainBaseUrl({ hostname: 'preview.localhost', search: '' }));
    });

    suite.test('明確指定 ?npcBrain= 時使用該端點（去尾斜線）', () => {
        assert.equals('https://brain.example.test:9000', resolveNpcBrainBaseUrl({
            hostname: 'eaglhuang.github.io', search: '?npcBrain=https%3A%2F%2Fbrain.example.test%3A9000/',
        }));
    });

    suite.test('無 location（原生平台）不設端點', () => {
        assert.equals(null, resolveNpcBrainBaseUrl(null));
        assert.equals(null, resolveNpcBrainBaseUrl(undefined));
    });

    suite.test('Node 環境下服務預設無端點，請求直接失敗（不發網路）', async () => {
        const service = new NpcDialogueService();
        assert.equals(null, service.baseUrl);
        let rejected = false;
        try {
            await service.requestDialogue({ generalId: 'zhang-fei', selectedKeywordKeys: [] } as never);
        } catch {
            rejected = true;
        }
        assert.isTrue(rejected, '未設定端點時應直接失敗，交由內建台詞後備');
    });

    suite.test('setBaseUrl 明確設定後端點生效', () => {
        const service = new NpcDialogueService();
        service.setBaseUrl(' http://127.0.0.1:9999/ ');
        assert.equals('http://127.0.0.1:9999', service.baseUrl);
    });

    return suite;
}
