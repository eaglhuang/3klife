// 外交出征（不進戰場、自動結算）勝敗＋存讀檔。倉庫根目錄：npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json docs/cloud-drivers/battle-campaign.ts
import { readFileSync } from 'fs';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { GameSession } from '../../assets/scripts/core/managers/GameSession';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../../assets/scripts/core/api/localserver/ApiSaveGateway';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { sortie } from '../../assets/scripts/ui/coreux/CampaignModel';
const { campaignHostOf } = require('../../assets/scripts/ui/scenes/lobby/LobbyRivalModel');
(async () => {
    services().initialize();
    const db = new MemoryStorageAdapter();
    const attach = (s: any) => { const p = new PlayerSaveService(db); s.setSaveService(new ApiSaveGateway(createLocalApi(p).api, p)); };
    const session: any = services().session; attach(session);
    await session.startNewGameWithStarters(101, JSON.parse(readFileSync('assets/resources/data/generals.json', 'utf8')));
    let gold = 0;
    const host = campaignHostOf({ session: () => session, gold: () => gold, grantGold: (n: number) => { gold += n; }, random: Math.random, nameOf: (id: string) => id, refresh: () => undefined, lookup: undefined, bringToFront: () => undefined }, () => undefined);
    const nation = session.rivals.nations.find((n: any) => !n.fallen);
    const lead = () => JSON.stringify(session.roster.map((g: any) => [g.id, g.vitality, g.generalFame, g.battleStats?.wins]));
    const before = lead();
    for (const [label, roll] of [['勝', 0], ['敗', 0.999]] as const) {
        const r = await sortie({ ...host, sortiesLeft: () => null, random: () => roll, ...(label === '敗' ? { squad: () => [{ id: 'x', name: 'x', str: 1, int: 1, lea: 1 }] } : {}) }, nation.id);
        process.stdout.write(`CAMPAIGN ${label} win=${r?.win} gold=${r?.gold} troops=${JSON.stringify(r?.troops)}\n`);
    }
    process.stdout.write('武將有變化=' + (before !== lead()) + ' 快照=' + session.offlineBattleSnapshots?.length + '\n');
    await session.save();
    const re: any = new GameSession(5); attach(re); re.setAutoSave(false); await re.load();
    process.stdout.write('重開 快照=' + re.offlineBattleSnapshots?.length + ' rivalsSame=' + (JSON.stringify(re.rivals) === JSON.stringify(session.rivals)) + '\n');
    process.exit(0);
})();
