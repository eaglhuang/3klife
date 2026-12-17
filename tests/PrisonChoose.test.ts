/**
 * PrisonChoose.test.ts — PROG-2-12404 監獄新畫面（先選再按確定；放走／收贖金再問一次）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PrisonChooseController } from '../assets/scripts/ui/core/PrisonChooseController';
import type { PrisonEntry } from '../assets/scripts/core/systems/PrisonerOfWar';

const SPEC = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec');
const entry = (uid: string, name: string, withTarget = true): PrisonEntry<unknown> => ({ targetUid: uid, targetName: name, imprisonedSeason: 0, capturedSeason: 0, factionId: 'wei', yieldPerSeason: { intel: 7, resource: 85 }, target: withTarget ? { id: uid } : undefined, visits: 1 });

function rig(opts: { n?: number; persuadeOk?: boolean; noTarget?: boolean; noRansom?: boolean } = {}) {
    const names = ['徐晃', '張郃', '郭淮', '夏侯尚', '曹洪', '于禁', '樂進'];
    const prisoners = names.slice(0, opts.n ?? 2).map((nm, i) => entry('u' + i, nm, !(opts.noTarget && i === 0)));
    const log: string[] = [];
    let gold = 3200;
    const session: any = {
        prison: { pending: [], prisoners },
        gameTime: { totalSeasonsElapsed: 2 },
        async visitPrisoner(uid: string) { log.push('visit:' + uid); prisoners.find((p) => p.targetUid === uid)!.visits = 2; return { visits: 2, line: '神色稍緩' }; },
        async persuadeImprisoned(uid: string) {
            log.push('recruit:' + uid);
            if (opts.persuadeOk) { prisoners.splice(prisoners.findIndex((p) => p.targetUid === uid), 1); return { ok: true, rate: 34.6, roll: 1, line: '願降' }; }
            return { ok: false, reason: 'PERSUADE_FAILED', rate: 34.6, roll: 99, line: '寧死不降' };
        },
        async releaseImprisoned(uid: string) { log.push('release:' + uid); prisoners.splice(prisoners.findIndex((p) => p.targetUid === uid), 1); return { nationId: 'wei', relationGain: 15, line: '放走了' }; },
        ransomOfferOf: () => (opts.noRansom ? null : { gold: 8400, nationId: 'wei', nationName: '魏' }),
        async acceptRansom(uid: string, grant: (n: number) => void) { log.push('ransom:' + uid); prisoners.splice(prisoners.findIndex((p) => p.targetUid === uid), 1); grant(8400); return { ok: true, gold: 8400, nationId: 'wei', relationGain: 8, line: '收了贖金' }; },
    };
    const c = new PrisonChooseController({ session, grantGold: (n) => { gold += n; }, wallet: { gold: () => gold }, persuadeRateOf: () => 34.6 });
    c.open();
    return { c, log, gold: () => gold };
}
function ids(file: string): Set<string> {
    const out = new Set<string>();
    const walk = (n: any): void => { if (n.id) out.add(n.id); (n.children ?? []).forEach(walk); };
    walk(JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', file), 'utf8')).root);
    return out;
}

export function createPrisonChooseSuite(): TestSuite {
    const suite = new TestSuite('PrisonChoose (監獄新畫面 PROG-2-12404)');

    suite.test('預設選勸降、金鈕「就勸降」；點選項只換選擇不執行；小字用真實數字', async () => {
        const { c, log } = rig();
        let v = c.getView();
        assert.equals('recruit', v.selected);
        assert.equals('就勸降', v.texts.btnPrisonPrimaryLabel);
        assert.equals('成功 34.6%　失敗就重算探望', v.texts.optRecruitSub);
        assert.equals('招降機會 +' + v.texts.optVisitSub.split('+')[1].split('%')[0] + '%　已算 1／' + v.texts.optVisitSub.split('／')[1], v.texts.optVisitSub);
        assert.equals('黃金 +8400、和魏交情 +' + v.texts.optRansomSub.split('+')[2], v.texts.optRansomSub);
        assert.isTrue(c.select('visit'));
        assert.equals(0, log.length);
        v = c.getView();
        assert.equals('就去探望', v.texts.btnPrisonPrimaryLabel);
    });

    suite.test('探望、勸降直接執行；勸降失敗後選擇清空、金鈕灰「先選一個」', async () => {
        const { c, log } = rig();
        c.select('visit');
        await c.confirm();
        assert.equals('visit:u0', log[0]);
        assert.equals('神色稍緩', c.getView().texts.prisonSpeech);
        c.select('recruit');
        await c.confirm();
        const v = c.getView();
        assert.equals(null, v.selected);
        assert.equals('先選一個', v.texts.btnPrisonPrimaryLabel);
        assert.isTrue(!v.enabled.btnPrisonPrimary);
        assert.equals(null, await c.confirm());
        assert.equals('u0', v.targetUid, '失敗仍留在同一位');
    });

    suite.test('勸降成功：離開監獄、自動換到下一位，預設重新選勸降；最後一位走後顯示空畫面', async () => {
        const { c } = rig({ persuadeOk: true });
        await c.confirm();
        let v = c.getView();
        assert.equals('u1', v.targetUid);
        assert.equals('recruit', v.selected);
        await c.confirm();
        v = c.getView();
        assert.equals(null, v.targetUid);
        assert.isTrue(v.actives.prisonEmptyHint && !v.actives.prisonChoosePanel);
    });

    suite.test('放走、收贖金救不回來：第一次按進再問一次，「再想想」取消不執行，確定才做；贖金入帳', async () => {
        const a = rig();
        a.c.select('release');
        await a.c.confirm();
        let v = a.c.getView();
        assert.equals('confirm', v.phase);
        assert.isTrue(v.actives.prisonConfirmPanel && v.actives.btnPrisonCancel);
        assert.equals('確定放走', v.texts.btnPrisonPrimaryLabel);
        assert.equals(0, a.log.length);
        a.c.cancelConfirm();
        assert.equals('choose', a.c.getView().phase);
        assert.equals(0, a.log.length);
        a.c.select('release');
        await a.c.confirm();
        await a.c.confirm();
        assert.equals('release:u0', a.log[0]);
        const b = rig();
        b.c.select('ransom');
        await b.c.confirm();
        await b.c.confirm();
        assert.equals('ransom:u0', b.log[0]);
        assert.equals(3200 + 8400, b.gold());
    });

    suite.test('不能選的選項點了沒反應：原勢力不在就不能收贖金；沒武將快照不能勸降', () => {
        const a = rig({ noRansom: true });
        assert.isTrue(!a.c.select('ransom'));
        assert.equals('原勢力已不在，沒有人來贖', a.c.getView().texts.optRansomSub);
        const b = rig({ noTarget: true });
        assert.isTrue(!b.c.getView().enabled.btnOptRecruit);
        assert.isTrue(!b.c.select('recruit'));
    });

    suite.test('左側小頭像換人；超過 6 位時視窗跟著捲', () => {
        const { c } = rig({ n: 7 });
        let v = c.getView();
        assert.isTrue(v.actives.prisonAv5 && v.actives.prisonAvSel0);
        assert.isTrue(c.pickAvatar(2));
        v = c.getView();
        assert.equals('u2', v.targetUid);
        assert.isTrue(v.actives.prisonAvSel2);
    });

    suite.test('版面：橫直兩版含控制器用到的每個節點 id；欄寬放得下；畫面宣告直式版面', async () => {
        const views = [rig().c.getView()];
        const r = rig();
        r.c.select('release');
        await r.c.confirm();
        views.push(r.c.getView());
        views.push(rig({ n: 0 }).c.getView());
        for (const f of ['prison-choose-main.json', 'prison-choose-main.portrait.json']) {
            const have = ids(f);
            for (const v of views) for (const k of [...Object.keys(v.texts), ...Object.keys(v.actives), ...Object.keys(v.enabled)]) assert.isTrue(have.has(k), `${f} 缺節點 ${k}`);
        }
        const screen = JSON.parse(fs.readFileSync(path.join(SPEC, 'screens', 'prison-choose-screen.json'), 'utf8'));
        assert.equals('prison-choose-main.portrait', screen.layoutPortrait);
        for (const [f, col] of [['prison-choose-main.json', 1920 - 870 - 30], ['prison-choose-main.portrait.json', 1080 - 48]] as [string, number][]) {
            const L = JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', f), 'utf8'));
            const find = (n: any, id: string): any => { if (n.id === id) return n; for (const ch of n.children ?? []) { const x = find(ch, id); if (x) return x; } return null; };
            assert.isTrue(find(L.root, 'btnOptVisit').width + find(L.root, 'btnOptRecruit').width <= col, f);
        }
    });
    return suite;
}
