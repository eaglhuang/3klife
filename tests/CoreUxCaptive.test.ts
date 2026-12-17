import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PrisonerDisposalController, type PrisonerDisposalDeps } from '../assets/scripts/ui/core/PrisonerDisposalController';
import type { PendingPrisoner, PowDecision, PowResolution, PrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';
import { captiveScreen } from '../assets/scripts/ui/coreux/CaptiveLayout';
import { captiveChanceKey, CAPTIVE_PAGE_SWITCH, captiveView } from '../assets/scripts/ui/coreux/CaptiveModel';
import { CAPTIVE_TEXT, captiveText } from '../assets/scripts/ui/coreux/CaptiveText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = captiveText();

function captive(id: string, name: string, gender = '男'): PendingPrisoner {
    return {
        record: { targetUid: id, targetName: name, rarity: 'SR', decision: null, options: { persuadeRate: 32.6, recruitCost: { gold: 2000, troops: 500 }, prisonYield: { intel: 7, resource: 85 }, releaseFame: 300 } },
        target: { faction: '魏', str: 90, lea: 88, gender },
    };
}

/** 勸降一定失敗，其餘都成功 */
function rig(list: PendingPrisoner[], gold = 3200): { ctrl: PrisonerDisposalController; calls: PowDecision[] } {
    const prison = { pending: list, prisoners: [], fame: 0 } as unknown as PrisonState;
    const calls: PowDecision[] = [];
    const deps: PrisonerDisposalDeps = {
        session: {
            prison, military: { cityTroops: 1800 } as never, territoryLevel: 1,
            async resolvePrisoner(uid, decision) {
                calls.push(decision);
                const p = prison.pending.find((x) => x.record.targetUid === uid)!;
                const failed = decision === 'persuade';
                if (failed) p.record.decision = 'persuade';
                else prison.pending.splice(prison.pending.indexOf(p), 1);
                return {
                    decision, ok: !failed, reasons: failed ? ['PERSUADE_FAILED'] : [], joined: decision === 'recruit', imprisoned: decision === 'imprison', released: decision === 'release',
                    goldSpent: 0, cityTroopsSpent: 0, fameGained: 300, record: { ...p.record, decision },
                } as PowResolution;
            },
            async giftPrisoner() { return null; },
        },
        wallet: { gold: () => gold, spendGold: () => true },
    };
    const ctrl = new PrisonerDisposalController(deps);
    ctrl.open();
    return { ctrl, calls };
}

const layoutErrors = (ctrl: PrisonerDisposalController): string => UX_TEST_SIZES.flatMap((size) => {
    const s = captiveScreen(size.w, size.h, captiveView(ctrl, t)!, t, size.insets);
    return checkUxScreen(size, s.frame, s.items);
}).slice(0, 12).join('\n');

export function createCoreUxCaptiveSuite(): TestSuite {
    const suite = new TestSuite('CoreUxCaptive（俘虜處置新版型 PROG-2-12465）');

    suite.test('開關預設關；四選一照設計排列，預設亮招降，畫面不寫「已選」「灰色剪影」', () => {
        assert.isFalse(CAPTIVE_PAGE_SWITCH.enabled);
        const { ctrl } = rig([captive('xu-huang', '徐晃')]);
        const v = captiveView(ctrl, t)!;
        assert.equals('招降、放走、關起來、花錢招募', v.options.map((o) => o.title).join('、'));
        assert.equals('persuade', v.options.filter((o) => o.on).map((o) => o.id).join());
        assert.equals('招降機會：中等', v.chance);
        assert.equals('確定處置', v.go.label);
        assert.equals('徐晃', v.speaker);
        assert.isFalse(/已選|剪影/.test(JSON.stringify(captiveScreen(1920, 1080, v, t).items)));
    });

    suite.test('招降機會分三級', () => {
        assert.equals('low,mid,mid,high', [29.9, 30, 59.9, 60].map(captiveChanceKey).join());
    });

    suite.test('招降失敗：招降變暗、要重選才能確定；改放走後結果頁寫的是剛放走的那位', async () => {
        const { ctrl, calls } = rig([captive('xu-huang', '徐晃'), captive('zhang-he', '張郃')]);
        await ctrl.confirm();
        let v = captiveView(ctrl, t)!;
        assert.equals('招降機會：不肯投降', v.chance);
        assert.isFalse(v.options[0].enabled);
        assert.isFalse(v.go.enabled);
        assert.equals('徐晃：寧死不降！', v.say);
        ctrl.select('release');
        await ctrl.confirm();
        v = captiveView(ctrl, t)!;
        assert.equals('persuade,release', calls.join());
        assert.equals('徐晃', v.name);
        assert.equals('徐晃走了', v.speaker);
        assert.equals(0, v.options.length);
        assert.equals('處置下一位', v.go.label);
        assert.isTrue(ctrl.next());
        assert.equals('張郃', captiveView(ctrl, t)!.name);
    });

    suite.test('沒有俘虜就沒有畫面', () => {
        assert.isTrue(captiveView(rig([]).ctrl, t) === null);
    });

    suite.test('各尺寸版面（含瀏海）：一位、多位女將加送禮、錢不夠、招降失敗、結果頁', async () => {
        const one = rig([captive('xu-huang', '徐晃')]).ctrl;
        const many = rig([captive('zhu-rong', '祝融夫人大王', '女'), captive('zhang-he', '張郃')], 1234567).ctrl;
        const poor = rig([captive('xu-huang', '徐晃')], 0).ctrl;
        const failed = rig([captive('xu-huang', '徐晃')]).ctrl;
        await failed.confirm();
        const done = rig([captive('xu-huang', '徐晃'), captive('zhang-he', '張郃')]).ctrl;
        done.select('recruit');
        await done.confirm();
        for (const ctrl of [one, many, poor, failed, done]) assert.equals('', layoutErrors(ctrl));
    });

    suite.test('翻譯申請檔與備援表同值', () => {
        const file = path.join(__dirname, '..', 'i18n-requests', 'PROG-2-12465.json');
        const requests = (JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests;
        for (const r of requests) assert.equals(CAPTIVE_TEXT[r.key as keyof typeof CAPTIVE_TEXT], r.zhTW);
        assert.equals(Object.keys(CAPTIVE_TEXT).length - 1, requests.length);
    });

    return suite;
}
