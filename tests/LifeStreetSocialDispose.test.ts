/**
 * LifeStreetSocialDispose — 大街回大廳時，父節點已先銷毀（children 為 null）也不可在 dispose 丟例外
 * 重現來源：Cannot read properties of null (reading 'length')，getChildByName ← LifeStreetSocialHost.dispose ← LifeProtoScene.onDestroy
 * 測試樁不支援 cc 的 view 建構，所以只建立 dispose 用到的欄位（與真實建構結果同形）。
 */
import { TestSuite, assert } from './TestRunner';
import { Node, UITransform } from 'cc';
import { LifeStreetSocialHost, type LifeStreetSocialHostOpts } from '../assets/scripts/ui/life/cocos/LifeStreetSocialHost';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';

/** 模擬 Cocos 已銷毀的節點：isValid 為 false，children 已是 null，查子節點會丟例外 */
function destroyedRoot(): Node {
    const n = new Node('DeadActorRoot') as unknown as Record<string, unknown>;
    n['isValid'] = false;
    n['getChildByName'] = () => { throw new TypeError("Cannot read properties of null (reading 'length')"); };
    return n as unknown as Node;
}

/** 只要 isValid 為 false 就什麼都不做的假節點（代表還有效、但已 destroy 過的 view 節點） */
function fakeNode(valid: boolean, log: string[], tag: string): { node: Node } {
    const node = { isValid: valid, destroy: () => { log.push(`${tag}.destroy`); } } as unknown as Node;
    return { node };
}

export function createLifeStreetSocialDisposeSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSocialDispose（回大廳時父節點已銷毀）');

    suite.test('dispose 在頭像根節點已銷毀時不丟例外，其他清理照做', () => {
        const up = UITransform.prototype as unknown as { setAnchorPoint?: (x: number, y: number) => void };
        if (!up.setAnchorPoint) up.setAnchorPoint = () => undefined;
        const log: string[] = [];
        const opts: LifeStreetSocialHostOpts = {
            parent: new Node('ParentScene'),
            t: (k: string) => k,
            nameOf: (id: string) => id,
            realIdOf: (id: string) => id,
            presentLifeIds: () => ['gen_a', 'gen_b'],
            actorRoot: () => destroyedRoot(),
            headH: () => 40,
            isBlocked: () => false,
            isBlockedForNeeds: () => false,
        };
        // 建構子會建 cc 的面板，這裡跳過；只設 dispose 會碰到的欄位
        const host = Object.create(LifeStreetSocialHost.prototype) as unknown as Record<string, unknown>;
        Object.assign(host, {
            o: opts,
            disposed: false,
            unsubSeason: () => log.push('unsubSeason'),
            link: { destroy: () => log.push('link.destroy') },
            bubbles: new Map([['gen_a', { node: fakeNode(true, log, 'bubbleA').node, left: 1 }]]),
            bondPanel: null,
            pairMenu: fakeNode(true, log, 'pairMenu'),
            needPanel: fakeNode(true, log, 'needPanel'),
        });
        let threw = '';
        try { (host as unknown as LifeStreetSocialHost).dispose(); } catch (e) { threw = String(e); }
        assert.equals('', threw, 'dispose 不可丟例外');
        assert.isTrue(log.indexOf('link.destroy') >= 0 && log.indexOf('bubbleA.destroy') >= 0, `其他清理仍要做：${log.join(',')}`);
    });

    return suite;
}

export function createLifeProtoSceneDestroySuite(): TestSuite {
    const suite = new TestSuite('LifeProtoScene.onDestroy（步驟隔開、已銷毀不還池、貼圖只放一次）');

    suite.test('一步出錯記 console.error（附步驟名）並繼續後面步驟，不外拋', () => {
        const log: string[] = [];
        const errors: string[] = [];
        const realError = console.error;
        console.error = (...args: unknown[]) => { errors.push(String(args[0])); };
        let threw = '';
        try {
            const scene = Object.create(LifeProtoScene.prototype) as Record<string, unknown>;
            let decRef = 0;
            Object.assign(scene, {
                social: { dispose: () => { throw new Error('boom'); } },
                actors: [],
                actorTex: new Map(),
                headTextures: [{ decRef: () => { decRef++; } }, { decRef: () => { decRef++; } }],
                venueFigures: { hide: () => log.push('venueFigures.hide') },
                overlays: { releaseAll: () => log.push('overlays.releaseAll') },
                symbols: { dispose: () => log.push('symbols.dispose') },
                giftPanel: null, talk: null, artPath: '', streetEncounter: null, passerbyTalk: null, avatarColumn: null,
            });
            (scene as unknown as LifeProtoScene).onDestroy();
            log.push(`decRef=${decRef}`);
        } catch (e) {
            threw = String(e);
        } finally {
            console.error = realError;
        }
        assert.equals('', threw, 'onDestroy 不可外拋');
        assert.isTrue(errors.some((m) => m.indexOf('social.dispose') >= 0), `要記步驟名：${errors.join(',')}`);
        assert.isTrue(log.indexOf('venueFigures.hide') >= 0 && log.indexOf('overlays.releaseAll') >= 0 && log.indexOf('symbols.dispose') >= 0, `後面步驟要照做：${log.join(',')}`);
        assert.isTrue(log.indexOf('decRef=2') >= 0, '貼圖每張只 decRef 一次');
    });

    suite.test('已銷毀的頭像不碰節點、不還池', () => {
        const log: string[] = [];
        const deadView = {
            root: { isValid: false, removeFromParent: () => log.push('removeFromParent') },
            clearFaceFrames: () => log.push('clearFaceFrames'),
        };
        const scene = Object.create(LifeProtoScene.prototype) as Record<string, unknown>;
        Object.assign(scene, {
            social: null, actors: [{ id: 'gen_a', symId: 1, handle: 2, view: deadView }],
            actorTex: new Map(), headTextures: [], giftPanel: null, talk: null, artPath: '',
            headPool: { release: () => log.push('release') },
            anim: { unregister: () => log.push('unregister') },
            symbols: { system: { remove: () => log.push('remove') }, dispose: () => undefined },
            overlays: { releaseAll: () => undefined },
        });
        (scene as unknown as LifeProtoScene).onDestroy();
        assert.equals('remove,unregister', log.join(','), '只做不碰節點的清理，不 removeFromParent、不還池、不清圖');
    });

    return suite;
}
