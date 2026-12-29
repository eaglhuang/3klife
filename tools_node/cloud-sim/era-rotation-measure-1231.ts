import { GameSession, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { RIVAL_GROWTH_TUNING } from '../assets/scripts/core/systems/RivalGrowth';
import { setEraChaos } from '../assets/scripts/core/systems/EraShiftByCities';

// env: LORDS=wei,yuan,... STRENGTH=medium|strong SEEDS=N SEASONS=40 OUT=path
const lords = (process.env.LORDS ?? 'wei').split(',');
const strength = process.env.STRENGTH ?? 'medium';
const seeds = Number(process.env.SEEDS ?? 10);
const seasons = Number(process.env.SEASONS ?? 40);
const out: string[] = [];

function mulberry32(a: number): () => number {
    return () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

async function oneGame(lord: string, seed: number): Promise<{ reshuffles: number[] }> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: '?rivalGrowth=1' };
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    setEraChaos(true);
    const tendency = RIVAL_GROWTH_TUNING.tendency as unknown as { candidates: string[]; strength: string };
    const savedC = tendency.candidates, savedS = tendency.strength;
    tendency.candidates = [lord];
    tendency.strength = strength;
    try {
        const session = new GameSession(1);
        Object.defineProperty(session, 'clanUuid', { value: `seed-${lord}-${seed}`, configurable: true });
        session.setAutoSave(false);
        await session.setRivals(createRivalWorld());
        const rnd = mulberry32(seed);
        session.setRandomSource(rnd);
        Object.assign(session as unknown as { _playerSeatId: string; _npcPlayerId: string }, { _playerSeatId: 'sili', _npcPlayerId: 'npc-table-0' });
        const reshuffles: number[] = [];
        const inner = session as unknown as { _emit(n: string, p: unknown): void; _clock: { state: { totalSeasonsElapsed: number } } };
        const emit = inner._emit.bind(session);
        inner._emit = (n: string, p: unknown) => {
            if (n === GAME_SESSION_EVENTS.EraReshuffled) reshuffles.push(inner._clock.state.totalSeasonsElapsed);
            emit(n, p);
        };
        for (let q = 0; q < seasons; q++) await session.advanceSeason();
        return { reshuffles };
    } finally {
        tendency.candidates = savedC; tendency.strength = savedS;
        setEraChaos(null);
        setWorldTableOnForTest(null);
        setPreviewUrlSwitches(false);
        g.location = was;
    }
}

(async () => {
    for (const lord of lords) {
        for (let s = 1; s <= seeds; s++) {
            const r = await oneGame(lord, s);
            out.push(JSON.stringify({ lord, strength, seed: s, seasons: r.reshuffles.length ? undefined : seasons, reshuffleSeasons: r.reshuffles, years: r.reshuffles.map((x) => Math.ceil(x / 4)) }));
            process.stdout.write(out[out.length - 1] + '\n');
        }
    }
})().catch((e) => { console.error(e); process.exit(1); });
