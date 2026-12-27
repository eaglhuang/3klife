// @spec-source → 換季途中被關掉（來電被回收、記憶體不足重載）：季末步驟不可憑空消失
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { readJson } from './FirstYearSpringStreet.test';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const config = () => readJson('season-payroll.provisional');

async function setup() {
    services().initialize();
    const session = services().session as any;
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    await session.startNewGameWithStarters(5, readJson('generals'));
    // session 全套共用、別的套件會換存檔後端：這裡掛自己的，結束還原
    const previous = session._save;
    const adapter = new MemoryStorageAdapter() as any;
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(true);
    await session.save();
    const writes: any[] = [];
    const set = adapter.set.bind(adapter);
    adapter.set = async (key: string, value: any) => {
        if (key === 'player.save') writes.push(JSON.parse(typeof value === 'string' ? value : JSON.stringify(value)));
        return set(key, value);
    };
    return { session, writes, restore: () => { adapter.set = set; session.setAutoSave(false); session._save = previous; delete session._forceRetireOverAge; } };
}

const totals = (s: any) => JSON.stringify([s.military?.food, s.economy?.treasury, s.salaryLedger?.lastSettledSeason]);

export function createSeasonInterruptSuite(): TestSuite {
    const suite = new TestSuite('SeasonInterrupt 換季中途關掉');

    suite.test('換季存檔後就被關掉：重開後補跑季末步驟，結果和沒中斷一樣', async () => {
        const t = await setup();
        try {
            await t.session.advanceSeason();
            const cut = JSON.parse(JSON.stringify(t.session.createSnapshot()));
            assert.isTrue(t.session.seasonEndUnsettled());
            await t.session.settleMissedSeasonEnd(services().api, config());
            const full = totals(t.session.createSnapshot());
            await t.session.applySnapshot(cut);
            assert.isTrue(t.session.seasonEndUnsettled(), '重開讀到的是沒發薪的那一季');
            await t.session.settleMissedSeasonEnd(services().api, config());
            assert.equals(full, totals(t.session.createSnapshot()));
            assert.isFalse(t.session.seasonEndUnsettled());
            await t.session.settleMissedSeasonEnd(services().api, config());
            assert.equals(full, totals(t.session.createSnapshot()), '再叫一次不重複發薪、不重複收成');
        } finally { t.restore(); }
    });

    suite.test('新局與正常換季完不算漏結；下一季被關掉才算', async () => {
        const t = await setup();
        try {
            assert.isFalse(t.session.seasonEndUnsettled());
            await t.session.advanceSeason();
            await t.session.settleSeasonPayroll(config());
            assert.isFalse(t.session.seasonEndUnsettled());
            await t.session.advanceSeason();
            assert.isTrue(t.session.seasonEndUnsettled());
        } finally { t.restore(); }
    });

    suite.test('換季途中有人滿齡退役：整季結算完才寫檔', async () => {
        const t = await setup();
        try {
            await t.session.save();
            // 退役本身不在這裡驗：換成「退役途中要求存檔」
            let asked = 0;
            t.session._forceRetireOverAge = async () => { asked += 1; await t.session.save(); return [t.session.roster[1].id]; };
            t.writes.length = 0;
            const payload = await t.session.advanceSeason();
            assert.equals(1, asked);
            assert.equals(1, payload.forcedRetirements.length);
            assert.isTrue(t.writes.length >= 1, '有攔到寫入');
            const final = t.writes[t.writes.length - 1];
            for (const w of t.writes) {
                assert.equals(JSON.stringify([final.military, final.rivals]), JSON.stringify([w.military, w.rivals]), '中途的存檔不可只有半季');
            }
            t.writes.length = 0;
            await t.session.save();
            assert.equals(1, t.writes.length, '換季後存檔恢復正常');
        } finally { t.restore(); }
    });

    suite.test('季末步驟跑到一半被關掉：一筆都沒落盤，重開補跑只發一次', async () => {
        const t = await setup();
        try {
            await t.session.advanceSeason();
            const onDisk = JSON.parse(JSON.stringify(t.writes[t.writes.length - 1]));
            t.writes.length = 0;
            const release = t.session.holdSeasonSaves();
            await t.session.planSeasonEndListings();
            await t.session.planSeasonEndNpcBuys(services().api);
            await t.session.settleSeasonPayroll(config());
            t.session.applySeasonEndGrainDelist(config());
            assert.equals(0, t.writes.length, '放行前不寫檔');
            const full = totals(t.session.createSnapshot());
            await release();
            assert.equals(1, t.writes.length, '放行後只寫一次');
            await t.session.applySnapshot(onDisk);
            await t.session.settleMissedSeasonEnd(services().api, config());
            assert.equals(full, totals(t.session.createSnapshot()));
        } finally { t.restore(); }
    });

    suite.test('雲端覆蓋：蓋成已發過的不再發，蓋成沒發過的只發一次', async () => {
        const t = await setup();
        try {
            await t.session.advanceSeason();
            const unsettled = JSON.parse(JSON.stringify(t.session.createSnapshot()));
            await t.session.settleMissedSeasonEnd(services().api, config());
            const settled = JSON.parse(JSON.stringify(t.session.createSnapshot()));
            const paid = totals(settled);
            for (const cloud of [settled, unsettled, settled]) {
                await t.session.applySnapshot(JSON.parse(JSON.stringify(cloud)));
                await t.session.settleMissedSeasonEnd(services().api, config());
                await t.session.settleMissedSeasonEnd(services().api, config());
                assert.equals(paid, totals(t.session.createSnapshot()));
            }
        } finally { t.restore(); }
    });

    suite.test('舊檔沒有發薪紀錄：第一季之後不追補；只過一季的補一次', async () => {
        const t = await setup();
        try {
            await t.session.advanceSeason();
            const first = JSON.parse(JSON.stringify(t.session.createSnapshot()));
            await t.session.settleSeasonPayroll(config());
            await t.session.advanceSeason();
            const later = JSON.parse(JSON.stringify(t.session.createSnapshot()));
            delete later.salaryLedger;
            await t.session.applySnapshot(later);
            assert.isFalse(t.session.seasonEndUnsettled());
            await t.session.applySnapshot(first);
            await t.session.settleMissedSeasonEnd(services().api, config());
            const paid = totals(t.session.createSnapshot());
            await t.session.settleMissedSeasonEnd(services().api, config());
            assert.equals(paid, totals(t.session.createSnapshot()));
        } finally { t.restore(); }
    });

    suite.test('壓存檔有上限：卡住超過時限就放行，之後的進度寫得進去', async () => {
        const t = await setup();
        const ms = t.session.seasonSaveHoldMs;
        try {
            t.session.seasonSaveHoldMs = 10;
            t.writes.length = 0;
            t.session.holdSeasonSaves();
            await t.session.save();
            assert.equals(0, t.writes.length);
            await new Promise((r) => setTimeout(r, 60));
            assert.equals(1, t.writes.length, '逾時補存');
            await t.session.save();
            assert.equals(2, t.writes.length);
        } finally { t.session.seasonSaveHoldMs = ms; t.restore(); }
    });

    suite.test('半套存檔後補跑：NPC 買家這季不再買第二輪', async () => {
        const t = await setup();
        try {
            await t.session.advanceSeason();
            await t.session.planSeasonEndListings();
            const seller = t.session.roster[1].id;
            const base = t.session._marketListings[0];
            t.session._marketListings = [...t.session._marketListings, ...Array.from({ length: 30 }, (_, i) => (
                { ...base, id: `probe-${i}`, sellerId: seller, count: 1, unitPriceGold: 5, settledAt: null }))];
            const sold = () => t.session.createSnapshot().marketListings.filter((l: any) => l.sellerId === seller && l.settledAt !== null).length;
            // 半套：掛單與採購已落盤，發薪還沒
            await t.session.planSeasonEndNpcBuys(services().api);
            const once = sold();
            assert.isTrue(once > 0, '有買到');
            await t.session.settleMissedSeasonEnd(services().api, config());
            assert.equals(once, sold());
        } finally { t.restore(); }
    });

    suite.test('大廳換季前先補上一季漏掉的季末步驟', () => {
        const lobby = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        const body = lobby.slice(lobby.indexOf('private async _advanceSeasonWithSalaries()'));
        const fill = body.indexOf('settleMissedSeasonEnd(');
        assert.isTrue(fill > 0 && fill < body.indexOf('await session.advanceSeason()'));
        const hold = body.indexOf('holdSeasonSaves');
        const done = body.indexOf('await releaseSaves');
        assert.isTrue(hold > 0 && hold < body.indexOf('planSeasonEndListings') && done > body.indexOf('applySeasonEndGrainDelist'));
    });

    return suite;
}
