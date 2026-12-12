/**
 * AccountLinkPolicy.test.ts — 付費前必須綁定帳號、更新權杖存放位置（PROG-2-11862，doc_spec_1614 §5.1.1）
 */
import { assert, TestSuite } from './TestRunner';
import {
    AUTH_LINK_REQUIRED, checkLinkRequired, GLOBAL_RANK_ROUTES, isAccountLinked, PAYMENT_ROUTES, refreshTokenStorageFor, WEB_REFRESH_COOKIE_ATTRS,
} from '../assets/scripts/shared/api/AccountLinkPolicy';

export function createAccountLinkPolicySuite(): TestSuite {
    const suite = new TestSuite('AccountLinkPolicy (付費前必須綁定帳號 PROG-2-11862)');

    suite.test('未綁定呼叫每個付費端點都回 E795；綁定後放行', () => {
        assert.equals(3, PAYMENT_ROUTES.length);
        for (const route of PAYMENT_ROUTES) {
            const denied = checkLinkRequired({ route }, false);
            assert.isTrue(!denied.ok && denied.errorCode === AUTH_LINK_REQUIRED, route);
            assert.isTrue(checkLinkRequired({ route }, true).ok, route);
        }
    });

    suite.test('未綁定不可呼叫 A 級命令與全球排行寫入；B／C 級與讀榜不受限', () => {
        assert.isFalse(checkLinkRequired({ route: '/api/v1/cmd', tier: 'A' }, false).ok);
        assert.isTrue(checkLinkRequired({ route: '/api/v1/cmd', tier: 'B' }, false).ok);
        assert.isTrue(checkLinkRequired({ route: '/api/v1/cmd', tier: 'C' }, false).ok);
        for (const route of GLOBAL_RANK_ROUTES) assert.isFalse(checkLinkRequired({ route }, false).ok, route);
        assert.isTrue(checkLinkRequired({ route: '/api/v1/rank/board' }, false).ok);
        assert.isTrue(checkLinkRequired({ route: '/api/v1/commands' }, false).ok);
        assert.isTrue(checkLinkRequired({ route: '/api/v1/auth/guest' }, false).ok);
    });

    suite.test('綁定判斷：Google、Apple、Web 任一即算綁定', () => {
        assert.isFalse(isAccountLinked({}));
        assert.isFalse(isAccountLinked({ googleSub: null, appleSub: '', webSub: null }));
        assert.isTrue(isAccountLinked({ googleSub: 'g-1' }));
        assert.isTrue(isAccountLinked({ appleSub: 'a-1' }));
        assert.isTrue(isAccountLinked({ webSub: 'email:abc' }));
    });

    suite.test('Web 更新權杖只放 HttpOnly cookie；原生放系統安全儲存區', () => {
        assert.equals('httpOnlyCookie', refreshTokenStorageFor('web'));
        assert.equals('androidKeystore', refreshTokenStorageFor('android'));
        assert.equals('iosKeychain', refreshTokenStorageFor('ios'));
        assert.isTrue(WEB_REFRESH_COOKIE_ATTRS.includes('HttpOnly') && WEB_REFRESH_COOKIE_ATTRS.includes('Secure'));
    });

    suite.test('客戶端程式不把更新權杖寫進 IndexedDB／localStorage（靜態掃描）', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        const root = path.resolve(__dirname, '..', 'assets', 'scripts');
        const hits: string[] = [];
        const walk = (dir: string): void => {
            for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
                const p = path.join(dir, e.name);
                if (e.isDirectory()) walk(p);
                else if (e.name.endsWith('.ts')) {
                    fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
                        if (/refresh_?token/i.test(line) && /indexedDB|localStorage|IDBObjectStore/i.test(line)) hits.push(`${path.relative(root, p)}:${i + 1}`);
                    });
                }
            }
        };
        walk(root);
        assert.equals('', hits.join(', '), `不可把更新權杖寫進瀏覽器儲存：${hits.join(', ')}`);
    });

    return suite;
}
