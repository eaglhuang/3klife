/**
 * NpcDialogueEndpoint.test.ts — 中台位址只在本機開發或明確設定時才使用（PROG-2-10771）
 *
 * 鎖住：公開主機（試玩版）預設不呼叫中台、本機開發主機照舊指向 127.0.0.1:8765、
 * 明確設定（全域 NPC_BRAIN_URL、?npcBrain=）優先；服務層在未設定時不建立任何 XHR。
 */
import { assert, TestSuite } from './TestRunner';
import { NPC_BRAIN_LOCAL_DEV_URL, resolveNpcBrainBaseUrl } from '../assets/scripts/core/services/NpcBrainEndpoint';
import { NpcDialogueService } from '../assets/scripts/core/services/NpcDialogueService';

export function createNpcDialogueEndpointSuite(): TestSuite {
    const suite = new TestSuite('NpcDialogueEndpoint (中台位址守門 PROG-2-10771)');

    suite.test('公開試玩版主機預設不設定中台，不產生位址', () => {
        assert.equals('', resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', search: '' }));
        assert.equals('', resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', search: '?foo=1' }));
    });

    suite.test('非瀏覽器環境（無 location）視為未設定', () => {
        assert.equals('', resolveNpcBrainBaseUrl({}));
    });

    suite.test('本機開發主機（localhost／127.0.0.1／[::1]）預設指向本機中台', () => {
        assert.equals(NPC_BRAIN_LOCAL_DEV_URL, resolveNpcBrainBaseUrl({ hostname: 'localhost' }));
        assert.equals(NPC_BRAIN_LOCAL_DEV_URL, resolveNpcBrainBaseUrl({ hostname: '127.0.0.1' }));
        assert.equals(NPC_BRAIN_LOCAL_DEV_URL, resolveNpcBrainBaseUrl({ hostname: '[::1]' }));
        assert.equals(NPC_BRAIN_LOCAL_DEV_URL, resolveNpcBrainBaseUrl({ hostname: 'LOCALHOST' }));
    });

    suite.test('明確設定優先：全域 NPC_BRAIN_URL 與 ?npcBrain= 可在公開主機啟用，尾斜線會去掉', () => {
        assert.equals('https://brain.example.test', resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', configuredUrl: 'https://brain.example.test/' }));
        assert.equals('https://brain.example.test', resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', search: '?npcBrain=https%3A%2F%2Fbrain.example.test%2F' }));
        assert.equals('https://brain.example.test', resolveNpcBrainBaseUrl({ hostname: 'localhost', configuredUrl: 'https://brain.example.test' }));
    });

    suite.test('空白或壞掉的設定不算明確設定', () => {
        assert.equals('', resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', configuredUrl: '   ' }));
        assert.equals('', resolveNpcBrainBaseUrl({ hostname: 'eaglhuang.github.io', search: '?npcBrain=%E0%A4%A' }));
    });

    suite.test('公開主機未設定時，服務層不建立 XHR、直接失敗（不發網路請求）', async () => {
        const g = globalThis as { XMLHttpRequest?: unknown; location?: unknown };
        const originalXhr = g.XMLHttpRequest;
        const originalLocation = g.location;
        let created = 0;
        g.XMLHttpRequest = class { constructor() { created += 1; } };
        g.location = { hostname: 'eaglhuang.github.io', search: '' };
        try {
            const service = new NpcDialogueService();
            assert.isFalse(service.isConfigured());
            let rejected = false;
            try {
                await service.requestDialogue({ generalId: 'zhang-fei', selectedKeywordKeys: [] });
            } catch {
                rejected = true;
            }
            assert.isTrue(rejected, '未設定時請求必須失敗');
            assert.equals(0, created, '未設定時不得建立 XMLHttpRequest');
        } finally {
            g.XMLHttpRequest = originalXhr;
            g.location = originalLocation;
        }
    });

    return suite;
}
