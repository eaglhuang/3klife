/**
 * LifeChatLine — 大街閒聊／打招呼／兩人搭話的挑句（純邏輯，不依賴 cc、不寫台詞；讀檔由注入的 loader 負責）。
 *
 *  - 先找本人台詞：affinity-lines 的 greet／request／thanks（依交情分段與場合加權）；兩位武將之間先找 pair-dialogues。
 *  - 挑不到回 null，呼叫端退回通用翻譯鍵。同一位短時間不重複。
 *  - 只載目前語系；語系換了或 release() 時整批釋放。
 */
import { AffinityLineService, affinityStageOf, type AffinityStage, type AffinityStagedKind, type AffinityStageTable } from '../dialogue/AffinityLineService';
import { PairDialogueService, type PairDialoguePick } from '../dialogue/PairDialogueService';
import type { LobbyLineLoader } from '../dialogue/LobbyLineService';
import { unwrapPairFile } from './LifeChatter';

/** chat＝閒聊；greet＝打招呼 */
export type ChatOccasion = 'chat' | 'greet';
export interface ChatPool { readonly weight: number; readonly lines: readonly string[] }

/** 同一位最近幾句不再說 */
export const CHAT_RECENT_LIMIT = 4;

const CHAT_KINDS: readonly AffinityStagedKind[] = ['greet', 'request', 'thanks'];
/** 閒聊時各交情段的權重（順序同 CHAT_KINDS） */
const CHAT_WEIGHTS: Readonly<Record<AffinityStage, readonly number[]>> = {
    stranger: [4, 1, 0],
    acquaint: [3, 1, 0],
    friend: [2, 2, 1],
    close: [2, 1, 2],
};

export function chatPools(occasion: ChatOccasion, stage: AffinityStage, linesOf: (kind: AffinityStagedKind) => readonly string[]): ChatPool[] {
    const weights = occasion === 'greet' ? [1, 0, 0] : CHAT_WEIGHTS[stage];
    return CHAT_KINDS.map((kind, i) => ({ weight: weights[i], lines: weights[i] > 0 ? linesOf(kind) : [] }));
}

function usable(text: string): boolean {
    return text.trim().length > 0 && text.indexOf('life.') !== 0;
}

/** 依權重挑一句沒說過的；全說過就只避開上一句；只剩上一句或沒句回 null。recent 最後一筆是上一句。 */
export function pickChatLine(pools: readonly ChatPool[], recent: readonly string[], rng: () => number = Math.random): string | null {
    const last = recent.length > 0 ? recent[recent.length - 1] : null;
    for (const avoid of [recent, last === null ? [] : [last]]) {
        const open = pools
            .map((p) => ({ weight: p.weight, lines: p.lines.filter((l) => usable(l) && avoid.indexOf(l) < 0) }))
            .filter((p) => p.weight > 0 && p.lines.length > 0);
        if (open.length === 0) continue;
        let roll = rng() * open.reduce((s, p) => s + p.weight, 0);
        let at = 0;
        while (at < open.length - 1 && roll >= open[at].weight) { roll -= open[at].weight; at++; }
        const { lines } = open[at];
        return lines[Math.min(lines.length - 1, Math.floor(rng() * lines.length))];
    }
    return null;
}

export interface LifeChatVoiceDeps {
    loader: LobbyLineLoader;
    locale: () => string;
    stages: AffinityStageTable;
    random?: () => number;
}

interface Books { locale: string; affinity: AffinityLineService; pair: PairDialogueService }

export class LifeChatVoice {
    private books: Books | null = null;
    private readonly recent = new Map<string, string[]>();
    private readonly exchanges = new Map<string, PairDialoguePick>();
    private readonly random: () => number;

    public constructor(private readonly deps: LifeChatVoiceDeps) {
        this.random = deps.random ?? Math.random;
    }

    /** 載目前語系的台詞庫（重複呼叫不重讀；換語系先放掉舊的） */
    public prepare(): Promise<void> {
        const locale = this.deps.locale();
        if (this.books && this.books.locale !== locale) this.release();
        if (!this.books) {
            const { loader, stages } = this.deps;
            this.books = {
                locale,
                affinity: new AffinityLineService({ loader, locale: () => locale, stages }),
                pair: new PairDialogueService({
                    loader: { load: async (path) => unwrapPairFile(await loader.load(path)), release: (path) => loader.release(path) },
                    locale: () => locale,
                    random: this.random,
                }),
            };
        }
        const books = this.books;
        return Promise.all([...CHAT_KINDS.map((k) => books.affinity.ensure(k)), books.pair.ensure()]).then(() => {
            // 載入途中被釋放：載完立刻放掉
            if (this.books !== books) { books.affinity.releaseAll(); books.pair.releaseAll(); }
        });
    }

    /** 本人的一句；還沒載好、語系不對或沒句回 null */
    public line(generalId: string, occasion: ChatOccasion, friendship: number): string | null {
        const books = this.current();
        if (!books) return null;
        const pools = chatPools(occasion, affinityStageOf(friendship, this.deps.stages), (k) => books.affinity.linesOf(generalId, k, friendship));
        return this.remember(generalId, pickChatLine(pools, this.recent.get(generalId) ?? [], this.random));
    }

    /** 兩位武將搭話：turn 0 開頭、turn 1 回話（有兩人專屬對話就成對說），其餘說自己的招呼句 */
    public duo(speakerId: string, partnerId: string, turn: number, friendship: number): string | null {
        const books = this.current();
        if (!books) return null;
        const key = [speakerId, partnerId].sort().join('|');
        const had = this.exchanges.get(key);
        if (turn === 0) {
            const got = books.pair.pick(speakerId, partnerId, had?.lineId ?? null);
            if (got && got.first === speakerId) {
                this.exchanges.set(key, got);
                return this.remember(speakerId, got.text);
            }
            if (had) this.exchanges.set(key, { ...had, second: '' });
        } else if (turn === 1 && had && had.second === speakerId) {
            return this.remember(speakerId, had.reply);
        }
        return this.line(speakerId, 'greet', friendship);
    }

    public release(): void {
        this.books?.affinity.releaseAll();
        this.books?.pair.releaseAll();
        this.books = null;
        this.exchanges.clear();
    }

    private current(): Books | null {
        return this.books && this.books.locale === this.deps.locale() ? this.books : null;
    }

    private remember(generalId: string, text: string | null): string | null {
        if (text) this.recent.set(generalId, [...(this.recent.get(generalId) ?? []), text].slice(-CHAT_RECENT_LIMIT));
        return text;
    }
}
