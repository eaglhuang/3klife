/* eslint-disable */
/**
 * erawipe — 公開預設（不開任何開關，worldTableOn 用資料檔預設）一城一城攻，觀察天下重排會不會清掉玩家城。
 * 攻城入口：CampaignModel.sortie（出征頁按鈕同一支），deps 與 LobbyRivalModel.campaignHostOf 同組方法。
 * 只讀取統計；_resetWorldTruth 只包一層計數，不改行為。
 * 環境變數：ERA_SEED 亂數種子；ERA_SEASONS 季數上限；ERA_OUT 輸出檔。
 */
import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../../assets/scripts/core/managers/GameSession';
import { sortie } from '../../../assets/scripts/ui/coreux/CampaignModel';
import { campaignSortiesLeft } from '../../../assets/scripts/core/systems/RivalCampaignQuota';
import { worldTableView } from '../../../assets/scripts/core/world/CityStartOwners';

const ROOT = path.join(__dirname, '..', '..', '..');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const geo = readJson('assets/resources/data/world-geo.v1.json');
const MAX_SEASONS = Number(process.env.ERA_SEASONS || 80);
const SEED = Number(process.env.ERA_SEED || 20261229);
const OUT = process.env.ERA_OUT || '/tmp/claude-0/s/130983339443/scratchpad/erawipe-out.txt';
const AFTER_SEASONS = 8;

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function main(): Promise<void> {
    const lines: string[] = [];
    const say = (s: string) => { lines.push(s); };
    const generals = readJson('assets/resources/data/generals.json');
    const list: any[] = Array.isArray(generals) ? generals : Object.values(generals);
    const roster = list.filter((g) => g && g.id && typeof g.str === 'number').slice(0, 3).map((g) => ({ ...g, faction: 'player' }));

    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster as never));
    const s = session as any;
    const reshuffles: number[] = [];
    const resets: number[] = [];
    const realEmit = s._emit.bind(s);
    s._emit = (name: string, d: unknown) => { if (name === 'game-session-era-reshuffled') reshuffles.push(session.gameTime.totalSeasonsElapsed); return realEmit(name, d); };
    const realReset = s._resetWorldTruth.bind(s);
    s._resetWorldTruth = () => { resets.push(session.gameTime.totalSeasonsElapsed); return realReset(); };

    const rand = rng(SEED);
    const seat = () => session.playerHallMapSeat;
    const fallenSet = () => new Set(session.rivals.nations.filter((n) => n.fallen).map((n) => n.id));
    // 公開城表（worldTableView）：玩家與各諸侯的城
    const cityOwner = (): Record<string, string> => worldTableView(seat(), fallenSet())?.cityOwner ?? {};
    const tally = (): { player: number; lords: Record<string, number> } => {
        const out = { player: 0, lords: {} as Record<string, number> };
        for (const o of Object.values(cityOwner())) {
            if (o === 'player') out.player += 1;
            else out.lords[o] = (out.lords[o] ?? 0) + 1;
        }
        return out;
    };
    const aliveLords = (t: { lords: Record<string, number> }) => Object.entries(t.lords).filter(([, n]) => n > 0);
    const terr = (): string => session.rivals.nations.filter((n) => !n.fallen).map((n) => `${n.id}:${n.territories}`).join(' ');
    const truthPlayer = (): string => { const c = s._worldSave?.worldCities; return c ? String(Object.values(c).filter((x: any) => x.ownerId === 'player').length) : 'none'; };
    const label = (t: { player: number; lords: Record<string, number> }) => `玩家城${t.player} 諸侯 ${aliveLords(t).map(([k, n]) => `${k}:${n}`).join(' ')}`;

    say(`seed=${SEED} seat=${seat()} 起始 ${label(tally())} 玩家領土(_territories)=${s._territories.length}`);
    say(`roster=${roster.map((g) => g.id).join(',')} 出征上限/季=${campaignSortiesLeft(session.rivals, session.gameTime.totalSeasonsElapsed)}`);

    const pickTarget = (): string | null => {
        const cities = cityOwner();
        const mine = (id: string) => cities[id] === 'player';
        // 先打城最少的諸侯，留最大的那家到最後（讓「只剩一家且 9～12 城」可達）
        const cnt = tally().lords;
        const hits = Object.keys(cities).filter((id) => cities[id] && cities[id] !== 'player'
            && geo.roads.some((r: any) => (r.from === id && mine(r.to)) || (r.to === id && mine(r.from))));
        hits.sort((a, b) => (cnt[cities[a]] ?? 0) - (cnt[cities[b]] ?? 0));
        return hits.length ? cities[hits[0]] : null;
    };
    let attacks = 0, wins = 0, losses = 0;
    let stopAttack = false;
    let stopReason = '';
    const seasonLog = (tag: string, pre: string) => {
        const t = tally();
        const season = session.gameTime.totalSeasonsElapsed;
        say(`${tag} 季${season} 年${session.gameTime.currentYear} ${pre} ${label(t)} 玩家領土=${s._territories.length} 諸侯領土 ${terr()} 真城表玩家=${truthPlayer()} 重置=${resets.includes(season) ? 'Y' : 'n'}${reshuffles.includes(season) ? ' [重排]' : ''}`);
    };

    // 階段一：攻城直到只剩一家諸侯且城數落在 9～12
    for (let step = 0; step < MAX_SEASONS && !stopAttack; step++) {
        const season = session.gameTime.totalSeasonsElapsed;
        for (;;) {
            const t = tally();
            const alive = aliveLords(t);
            if (alive.length === 1 && alive[0][1] >= 9 && alive[0][1] <= 12) { stopAttack = true; stopReason = `只剩 ${alive[0][0]} ${alive[0][1]} 城，停手`; break; }
            if (alive.length === 1 && alive[0][1] > 12) { /* 繼續攻到 12 */ }
            if (campaignSortiesLeft(session.rivals, season) <= 0) break;
            const nationId = pickTarget();
            if (!nationId) { say(`  季${season} 無相鄰可攻目標`); break; }
            const res = await sortie({
                world: () => session.rivals,
                setWorld: (w) => session.setRivals(w),
                squad: () => session.rivalBattleSquadWithIds(),
                gold: () => 0,
                grantGold: () => undefined,
                random: rand,
                sortiesLeft: () => campaignSortiesLeft(session.rivals, season),
                season: () => session.gameTime.totalSeasonsElapsed,
                recordBattle: (squad, id, battle) => { session.recordRivalCampaign(squad, id, battle); },
                recordWar: () => undefined,
                lostCities: () => [],
            } as never, nationId);
            if (!res) { say(`  季${season} 出征被擋 target=${nationId}`); break; }
            attacks += 1;
            res.win ? (wins += 1) : (losses += 1);
            say(`  季${season} 攻 ${nationId} ${res.win ? '勝' : '敗'} 得城=${res.land}`);
        }
        if (stopAttack) break;
        const pre = label(tally());
        let advErr = '';
        try { await session.advanceSeason(Date.now()); } catch (e: any) { advErr = String(e?.name ?? e); }
        seasonLog('攻城期', `[進前 ${pre}]${advErr ? ' ERR=' + advErr : ''}`);
        if (advErr) { stopReason = 'advanceSeason 丟錯 ' + advErr; stopAttack = true; break; }
        const alive = aliveLords(tally());
        if (alive.length === 0) { stopReason = '諸侯全沒'; stopAttack = true; }
    }
    say(`階段一結束：${stopReason || '季上限'}；攻擊 ${attacks} 次 勝 ${wins} 敗 ${losses}`);

    // 階段二：不再攻，至少推進 AFTER_SEASONS 季（每季觀察）
    let advErr2 = '';
    for (let i = 0; i < AFTER_SEASONS; i++) {
        try { await session.advanceSeason(Date.now()); } catch (e: any) { advErr2 = String(e?.name ?? e); break; }
        seasonLog('觀察期', '');
    }
    if (advErr2) say(`觀察期丟錯：${advErr2}`);
    say(`總結 重置季=${JSON.stringify(resets)} 重排季=${JSON.stringify(reshuffles)} 最後 ${label(tally())}`);
    fs.writeFileSync(OUT, lines.join('\n') + '\n');
    process.stdout.write(lines.join('\n') + '\n');
}

main().then(() => process.exit(0), (e) => { process.stdout.write('FAIL ' + (e?.stack ?? e) + '\n'); process.exit(1); });
