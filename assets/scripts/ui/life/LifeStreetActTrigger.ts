/** When two idle people on the street act on their own (pure logic, no cc). No affinity, no lines. */

export interface ActCandidate { readonly id: string; readonly x: number; readonly y: number; readonly bodyW: number }

export const ACT_FIRST_WAIT_SEC = 6;
export const ACT_GAP_MIN_SEC = 12;
export const ACT_GAP_MAX_SEC = 22;
export const ACT_QA_GAP_SEC = 1;
/** how close two people stand to start an act, in body widths */
export const ACT_NEAR_BODIES = 3;

const RELATION_OF: Readonly<Record<string, string>> = { friend: '好友', rival: '對手' };

/** a random nearby pair; anyDistance is for the QA switch */
export function pickActPair(people: readonly ActCandidate[], rnd: () => number, anyDistance = false): [string, string] | null {
    const pairs: [string, string][] = [];
    for (let i = 0; i < people.length; i++) {
        for (let j = i + 1; j < people.length; j++) {
            const a = people[i];
            const b = people[j];
            const w = Math.max(a.bodyW, b.bodyW);
            if (anyDistance || (Math.abs(a.x - b.x) <= w * ACT_NEAR_BODIES && Math.abs(a.y - b.y) <= w)) pairs.push([a.id, b.id]);
        }
    }
    return pairs.length ? pairs[Math.floor(rnd() * pairs.length)] : null;
}

/** plain small acts fit anyone; a duo skit needs the matching relation */
export function pickActScript(scripts: readonly { id: string; relation: string }[], relationKind: string, rnd: () => number): string | null {
    const want = RELATION_OF[relationKind];
    const fit = scripts.filter((s) => !s.relation || s.relation === want);
    return fit.length ? fit[Math.floor(rnd() * fit.length)].id : null;
}

/** ?streetActQa=1 plays every script in turn, ?streetActQa=<id> repeats one; null = off */
export function actQaOf(search: string | null | undefined): string | null {
    const m = /[?&]streetActQa=([^&#]+)/.exec(search ?? '');
    return m ? decodeURIComponent(m[1]) : null;
}
