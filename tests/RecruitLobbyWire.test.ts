import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { RecruitFlow } from '../assets/scripts/ui/coreux/RecruitFlow';
import { createRecruitHost, type RecruitLobbyDeps, type RecruitRescueResult } from '../assets/scripts/ui/coreux/RecruitLobbyWire';
import { installOfficerFeatureUnlocks, resetOfficerFeatureUnlocks } from '../assets/scripts/core/systems/OfficerFeatureUnlocks';

const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const HOUR = 3600000;

function rig(over: Partial<RecruitLobbyDeps> = {}) {
    const all = read('assets/resources/data/generals.json') as GeneralConfig[];
    const ids = (read('assets/resources/data/gacha-config.json') as { poolId: string; candidateIds: string[] }[]).find((p) => p.poolId === 'hero-pool')!.candidateIds;
    const s = { gold: 5000, roster: ['liu-bei'], last: null as number | null, toasts: [] as string[], opened: '', officer: false, saved: 0, now: 1000 * HOUR };
    const deps: RecruitLobbyDeps = {
        heroPoolIds: () => ids, generals: () => all, rosterIds: () => s.roster, gold: () => s.gold,
        spendGold: (n) => { if (s.gold < n) return false; s.gold -= n; return true; },
        addGenerals: async (gs) => { s.roster.push(...gs.map((g) => g.id)); s.saved++; },
        officer: () => ({ tier: 2, exp: 100 }), rescueLastMs: () => s.last,
        performRescue: async (now): Promise<RecruitRescueResult> => {
            if (s.last !== null && now - s.last < 8 * HOUR) return { ok: false, remainingMs: s.last + 8 * HOUR - now };
            s.last = now;
            return { ok: true, outcome: 'commoner', general: { id: 'r1', name: '王氏' } as unknown as GeneralConfig, qualityTag: 'R' };
        },
        now: () => s.now, lookup: (k) => k, areaOf: (g) => (g.id === 'zhao-yun' ? '長安' : null),
        openGeneral: (id) => { s.opened = id; }, openOfficer: () => { s.officer = true; }, toast: (m) => s.toasts.push(m), ...over,
    };
    return { s, flow: new RecruitFlow(createRecruitHost(deps)) };
}

function withUnlocks<T>(fn: () => Promise<T>): Promise<T> {
    installOfficerFeatureUnlocks(read('assets/resources/data/officer-feature-unlocks.json'));
    return fn().finally(() => resetOfficerFeatureUnlocks());
}

export function createRecruitLobbyWireSuite(): TestSuite {
    const suite = new TestSuite('RecruitLobbyWire（招賢館新畫面接大廳 PROG-2-12458）');

    suite.test('招募：價格 3,000、扣款、入名冊並存檔；黃金不夠不扣', () => withUnlocks(async () => {
        const r = rig();
        await r.flow.act('pick:4');
        await r.flow.act('hire');
        assert.equals(2000, r.s.gold);
        assert.isTrue(r.s.roster.includes('zhou-yu'));
        assert.equals(1, r.s.saved);
        const poor = rig(); poor.s.gold = 100;
        await poor.flow.act('pick:4');
        await poor.flow.act('hire');
        assert.equals(0, poor.s.saved);
    }));

    suite.test('民間尋訪：成功入冊回報經過；時間沒到提示還要等多久並留在原頁', () => withUnlocks(async () => {
        const r = rig();
        const next = await r.flow.act('visit');
        assert.equals('render', next.kind);
        assert.equals(1000 * HOUR, r.s.last);
        const again = await r.flow.act('back');
        assert.equals('render', again.kind);
        const wait = await r.flow.act('visit');
        assert.equals('render', wait.kind);
        assert.equals(1, r.s.toasts.length);
        assert.isTrue(r.s.toasts[0].length > 0);
        r.s.now += 9 * HOUR;
        await r.flow.act('visit');
        assert.equals(1000 * HOUR + 9 * HOUR, r.s.last);
    }));

    suite.test('名冊武將去名冊、官職不到走官職頁', () => withUnlocks(async () => {
        const r = rig();
        await r.flow.act('pick:1');
        const next = await r.flow.act('roster');
        assert.equals('close', next.kind);
        if (next.kind === 'close') next.after?.();
        assert.equals('liu-bei', r.s.opened);
        const low = rig({ officer: () => ({ tier: 0, exp: 0 }) });
        const locked = await low.flow.act('officer');
        assert.equals('close', locked.kind);
        if (locked.kind === 'close') locked.after?.();
        assert.isTrue(low.s.officer);
    }));

    suite.test('傳聞：有所在地點的人說地點，其餘改說不帶地點的一句，大家都看得到', () => withUnlocks(async () => {
        const r = rig();
        const texts = (): string[] => r.flow.draw(390, 844).items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
        await r.flow.act('pick:0');
        assert.isTrue(texts().some((t) => /路人|有人|聽聞|茶客|據說/.test(t) && !t.includes('長安')), texts().join('|'));
    }));

    return suite;
}
