/**
 * PrisonerDisposal.test.ts — PROG-2-12399 戰後俘虜處置新畫面（先選再按確定）
 *
 * 鎖住：點選項不會立刻處置；預設選勸降；勸降失敗後選擇清空、不代選花錢那項、金鈕灰「先選一個」；
 * 其他失敗保留選擇；成功進結果頁；不能選的選項點了沒反應；橫直兩版版面含所有控制器用到的節點 id，
 * 且四選項的格子放得進版面寬度。處置規則、機率、花費不在這裡改（沿用 resolvePrisoner）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PrisonerDisposalController, type PrisonerDisposalDeps } from '../assets/scripts/ui/core/PrisonerDisposalController';
import type { PendingPrisoner, PowDecision, PowResolution, PowRecord, PrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';

const SPEC = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec');

function record(uid: string, decision: PowDecision | null = null): PowRecord {
    return { targetUid: uid, targetName: uid === 'a' ? '徐晃' : '張郃', rarity: 'SR', decision, options: { persuadeRate: 32.6, recruitCost: { gold: 2000, troops: 500 }, prisonYield: { intel: 7, resource: 85 }, releaseFame: 300 } };
}
const pending = (uid: string, gender = '男'): PendingPrisoner => ({ record: record(uid), target: { faction: '魏', str: 90, lea: 88, gender } });

type Script = (decision: PowDecision, rec: PowRecord) => Partial<PowResolution>;

function rig(opts: { uids?: string[]; gold?: number; troops?: number; script?: Script; prisoners?: number } = {}): { c: PrisonerDisposalController; calls: PowDecision[]; state: { gold: number }; prison: PrisonState } {
    const prison = { pending: (opts.uids ?? ['a', 'b']).map((u) => pending(u)), prisoners: new Array(opts.prisoners ?? 0).fill({}), fame: 0 } as unknown as PrisonState;
    const calls: PowDecision[] = [];
    const state = { gold: opts.gold ?? 3200 };
    const script: Script = opts.script ?? ((d) => ({ joined: d === 'persuade' || d === 'recruit', imprisoned: d === 'imprison', released: d === 'release' }));
    const deps: PrisonerDisposalDeps = {
        session: {
            prison,
            military: { cityTroops: opts.troops ?? 1800 } as never,
            territoryLevel: 1,
            async resolvePrisoner(uid, decision) {
                calls.push(decision);
                const p = prison.pending.find((x) => x.record.targetUid === uid)!;
                const patch = script(decision, p.record);
                const failed = (patch.reasons ?? []).length > 0;
                if (failed) {
                    if (patch.reasons!.includes('PERSUADE_FAILED')) p.record.decision = 'persuade';
                } else {
                    prison.pending.splice(prison.pending.indexOf(p), 1);
                }
                return { decision, ok: !failed, reasons: [], joined: false, imprisoned: false, released: false, goldSpent: 0, cityTroopsSpent: 0, fameGained: 0, record: { ...p.record, decision }, ...patch } as PowResolution;
            },
            async giftPrisoner() { return null; },
        },
        wallet: { gold: () => state.gold, spendGold: (n) => { state.gold -= n; return true; } },
    };
    const c = new PrisonerDisposalController(deps);
    c.open();
    return { c, calls, state, prison };
}

function layoutIds(file: string): Set<string> {
    const ids = new Set<string>();
    const walk = (n: any): void => { if (n.id) ids.add(n.id); (n.children ?? []).forEach(walk); };
    walk(JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', file), 'utf8')).root);
    return ids;
}

export function createPrisonerDisposalSuite(): TestSuite {
    const suite = new TestSuite('PrisonerDisposal (戰後俘虜處置：先選再按確定 PROG-2-12399)');

    suite.test('開畫面預設選勸降，金鈕寫「就勸降」；點其他選項只換選擇、不執行處置', async () => {
        const { c, calls } = rig();
        let v = c.getView();
        assert.equals('persuade', v.selected);
        assert.equals('就勸降', v.texts.btnDispPrimaryLabel);
        assert.isTrue(v.actives.optPersuadeBadge && !v.actives.optRecruitBadge);
        assert.isTrue(c.select('imprison'));
        v = c.getView();
        assert.equals('imprison', v.selected);
        assert.equals('就關進監獄', v.texts.btnDispPrimaryLabel);
        assert.equals(0, calls.length, '還沒按確定，不處置');
    });

    suite.test('按確定才處置：成功進結果頁，金鈕變「處置下一位」，勸降成功多一顆「看看徐晃」', async () => {
        const { c, calls } = rig();
        const res = await c.confirm();
        assert.equals('persuade', calls[0]);
        assert.isTrue(!!res?.ok);
        const v = c.getView();
        assert.equals('result', v.phase);
        assert.isTrue(v.actives.dispResultPanel && !v.actives.dispChoosePanel);
        assert.equals('徐晃加入了', v.texts.dispResultTitle);
        assert.equals('處置下一位', v.texts.btnDispPrimaryLabel);
        assert.equals('看看徐晃', v.texts.btnDispSecondaryLabel);
        assert.equals('a', c.joinedGeneralId);
        assert.isTrue(c.next(), '還有一位');
        assert.equals('b', c.getView().targetUid);
        assert.equals('persuade', c.getView().selected, '下一位重新預設選勸降');
    });

    suite.test('勸降失敗：留在選擇頁、選擇清空、不代選花錢招募；金鈕灰「先選一個」；勸降鍵鎖住', async () => {
        const { c, calls } = rig({ script: (d) => (d === 'persuade' ? { reasons: ['PERSUADE_FAILED'] } : { joined: true }) });
        await c.confirm();
        const v = c.getView();
        assert.equals('choose', v.phase);
        assert.equals(null, v.selected, '失敗後不自動選任何一項');
        assert.isTrue(!v.actives.optRecruitSel && !v.actives.optPersuadeSel);
        assert.equals('先選一個', v.texts.btnDispPrimaryLabel);
        assert.isTrue(!v.enabled.btnDispPrimary, '沒選不能按確定');
        assert.isTrue(!v.enabled.btnOptPersuade, '不能再勸');
        assert.equals('不肯投降，不能再勸了', v.texts.optPersuadeSub);
        assert.equals(null, await c.confirm(), '沒選就按確定不動作');
        assert.equals(1, calls.length);
        assert.isTrue(!c.select('persuade'), '勸降已失敗不能再選');
        assert.isTrue(c.select('recruit'));
        assert.equals('就花錢招募', c.getView().texts.btnDispPrimaryLabel);
    });

    suite.test('不能選的選項點了沒反應：黃金不足、兵源不足、監獄已滿，選項小字寫原因', () => {
        const poor = rig({ gold: 100 }).c;
        assert.isTrue(!poor.select('recruit'));
        assert.equals('黃金不足', poor.getView().texts.optRecruitSub);
        const noTroops = rig({ troops: 10 }).c;
        assert.equals('城市兵源不足', noTroops.getView().texts.optRecruitSub);
        const full = rig({ prisoners: 3 }).c;
        assert.isTrue(!full.select('imprison'));
        assert.equals('監獄已滿', full.getView().texts.optImprisonSub);
        assert.isTrue(full.select('release'));
    });

    suite.test('其他失敗（例如黃金被扣光）保留原選擇並說明原因，不進結果頁', async () => {
        const { c } = rig({ script: () => ({ reasons: ['GOLD_SHORT'] }) });
        c.select('recruit');
        await c.confirm();
        const v = c.getView();
        assert.equals('choose', v.phase);
        assert.equals('recruit', v.selected);
        assert.equals('黃金不足', v.texts.dispSpeech);
    });

    suite.test('選項小字用真實數字：成功率、花費、每季所得、名聲；一位時下一位鈕不可按；最後一位處置完是「回大廳」', async () => {
        const { c } = rig({ uids: ['a'] });
        const v = c.getView();
        assert.equals('成功 32.6%　失敗就不能再勸', v.texts.optPersuadeSub);
        assert.equals('黃金 2000、城市兵源 500', v.texts.optRecruitSub);
        assert.equals('每季情報 7、資源 85', v.texts.optImprisonSub);
        assert.equals('名聲 +300', v.texts.optReleaseSub);
        assert.equals('魏  武力 272  統率 266', v.texts.dispMeta);
        assert.isTrue(!v.enabled.btnDispSecondary);
        await c.confirm();
        assert.equals('回大廳', c.getView().texts.btnDispPrimaryLabel);
        assert.isTrue(!c.next(), '沒有下一位了');
    });

    suite.test('武將名旁的陣營不露出英文代碼：enemy 顯示「在野」，蜀魏吳照舊', () => {
        const { c, prison } = rig({ uids: ['a'] });
        (prison.pending[0].target as { faction: string }).faction = 'enemy';
        assert.equals('在野  武力 272  統率 266', c.getView().texts.dispMeta);
        (prison.pending[0].target as { faction: string }).faction = 'shu';
        assert.equals('蜀  武力 272  統率 266', c.getView().texts.dispMeta);
        assert.isFalse(/enemy/i.test(c.getView().texts.dispMeta));
    });

    suite.test('版面：橫直兩版都含控制器用到的每個節點 id', async () => {
        const views = [rig().c.getView()];
        const done = rig({ script: () => ({ joined: true }) });
        await done.c.confirm();
        views.push(done.c.getView());
        for (const file of ['prisoner-disposal-main.json', 'prisoner-disposal-main.portrait.json']) {
            const ids = layoutIds(file);
            for (const v of views) {
                for (const key of [...Object.keys(v.texts), ...Object.keys(v.actives), ...Object.keys(v.enabled)]) {
                    assert.isTrue(ids.has(key), `${file} 缺節點 ${key}`);
                }
            }
        }
    });

    suite.test('版面：四選項格子放得進欄寬（橫式右欄 1040、直式 1032），畫面宣告了直式版面', () => {
        const screen = JSON.parse(fs.readFileSync(path.join(SPEC, 'screens', 'prisoner-disposal-screen.json'), 'utf8')) as { layoutPortrait?: string };
        assert.equals('prisoner-disposal-main.portrait', screen.layoutPortrait);
        const colWidth: Record<string, number> = { 'prisoner-disposal-main.json': 1920 - 850 - 30, 'prisoner-disposal-main.portrait.json': 1080 - 48 };
        for (const file of Object.keys(colWidth)) {
            const layout = JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', file), 'utf8'));
            const find = (n: any, id: string): any => { if (n.id === id) return n; for (const ch of n.children ?? []) { const r = find(ch, id); if (r) return r; } return null; };
            // A cell without a width stretches between its two margins, given as a share of the column
            const share = (v: number | string | undefined): number => (typeof v === 'string' ? (parseFloat(v) / 100) * colWidth[file] : v ?? 0);
            const wide = (n: any): number => n.width ?? colWidth[file] - share(n.widget.left) - share(n.widget.right);
            const a = find(layout.root, 'btnOptPersuade'); const b = find(layout.root, 'btnOptRecruit');
            assert.isTrue(wide(a) + wide(b) <= colWidth[file], `${file}：兩格 ${wide(a) + wide(b)} 放得進 ${colWidth[file]}`);
            const c = find(layout.root, 'btnOptImprison'); const d = find(layout.root, 'btnOptRelease');
            assert.equals(wide(a), wide(c)); assert.equals(wide(b), wide(d));
        }
    });

    suite.test('連按兩次：2 名俘虜只處置 1 名，忙碌中不能換人、改選、送禮', async () => {
        const { c, calls, prison } = rig();
        c.select('release');
        const first = c.confirm();
        const second = c.confirm();
        assert.isFalse(c.select('imprison'));
        c.cycle(1);
        assert.equals(null, await c.gift());
        assert.equals(null, await second);
        assert.isTrue(!!(await first));
        assert.equals('release', calls.join(','));
        assert.equals(1, prison.pending.length);
        assert.isTrue(c.next());
        assert.isTrue(c.select('release'), '處理完就解除忙碌');
        assert.isTrue(!!(await c.confirm()));
        assert.equals(0, prison.pending.length);
    });

    return suite;
}
