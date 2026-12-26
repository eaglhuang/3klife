// @spec-source → 一週劇情資料格式（1226-f）§5、§6；spec-1228a
/**
 * LifeWeekEntry — 一週劇情在大街的入口與整頁播放（薄接線：規則在 core/life，版面在 ui/coreux）。
 * 一次看完；中途離開從頭看。看到結局就記旗標（story.trigger → 既有 storyMeta），不加存檔欄位。
 */
import { Node } from 'cc';
import {
    isLifeWeekDynamic, lifeWeekSayFile, lifeWeekSays, lifeWeekYouthPair, resolveLifeWeekCast, lifeWeekSayText, normalizeLifeWeek,
    type LifeWeek, type LifeWeekRoster, type LifeWeekSay,
} from '../../../core/life/LifeWeek';
import {
    lifeWeekAct, lifeWeekScene, lifeWeekStoryId, nextLifeWeek, startLifeWeek, type LifeWeekPlay,
} from '../../../core/life/LifeWeekPlay';
import { isCaptive } from '../../../core/systems/GeneralCaptivity';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import { GENERAL_ART_MANIFEST_JSON, manifestHasArt, type GeneralArtManifest } from '../../../core/systems/GeneralArtPaths';
import { LIFE_WEEK_LEAVE, lifeWeekScreen } from '../../coreux/LifeWeekLayout';
import { UxPage } from '../../coreux/UxPage';
import { lifeWeekPageView, type LifeWeekArt } from '../../coreux/LifeWeekView';

export const LIFE_WEEK_PAGE = 'LifeWeekStory';

export class LifeWeekEntry {
    private _weeks: LifeWeek[] = [];
    private _art: LifeWeekArt = { icons: {}, generals: {} };
    private _loading: Promise<void> | null = null;
    private _ready = false;
    private _page: UxPage | null = null;
    /** 武將表：訪客的年齡、性別、名字從這裡查 */
    private _catalog = new Map<string, { age?: number; gender?: string; name?: string }>();
    /** 開局少年候選（starter-youth-config） */
    private _youths: string[] = [];
    /** 已經有少年圖的候選（美術 id＝<武將id>-young） */
    private _young = new Set<string>();
    /** 目前代入的同齡夥伴與年齡（只影響劇情） */
    private _peer: { id: string; age: number } | null = null;
    /** 台詞庫檔（目前語系，缺檔退 zh-TW），鍵＝dir/name */
    private _lines = new Map<string, unknown>();

    /** 讀故事檔與紀錄用的劇本表；讀不到就當沒有故事 */
    public load(): Promise<void> {
        return (this._loading ??= (async () => {
            const res = services().resource;
            const index = await res.loadJson('data/life-weeks/index') as { weeks?: string[] };
            const raws = await Promise.all((index.weeks ?? []).map((id) => res.loadJson(`data/life-weeks/${id}`)));
            this._weeks = raws.map((raw) => normalizeLifeWeek(raw)).filter((w): w is LifeWeek => w !== null);
            this._art = await res.loadJson('data/life-weeks/art') as LifeWeekArt;
            await services().loadBloodlineRuleTables();
            const all = await res.loadJson('data/generals') as Array<{ id: string; age?: number; gender?: string; name?: string }>;
            this._catalog = new Map(all.map((g) => [g.id, g]));
            const youth = await res.loadJson('data/starter-youth-config') as { candidates?: Array<{ id: string }> };
            this._youths = (youth.candidates ?? []).map((c) => c.id);
            // 清單裡有少年頭像才換（沒放圖或清單讀不到就用原本的像）
            const manifest = await res.loadJson(GENERAL_ART_MANIFEST_JSON).catch(() => null) as GeneralArtManifest | null;
            this._young = new Set(manifest ? this._youths.filter((id) => manifestHasArt(manifest, `${id}-young`, 'avatar')) : []);
            const locale = services().i18n.currentLocale;
            for (const week of this._weeks) {
                for (const { say } of lifeWeekSays(week)) {
                    const { dir, name } = lifeWeekSayFile(say);
                    if (this._lines.has(`${dir}/${name}`)) continue;
                    const file = await res.loadJson(`data/${dir}/${locale}/${name}`).catch(() => res.loadJson(`data/${dir}/zh-TW/${name}`)).catch(() => null);
                    this._lines.set(`${dir}/${name}`, file);
                }
            }
            this._ready = true;
        })().catch((error) => {
            console.warn('[LifeWeek] load failed', error);
            this._loading = null; // 下次再試
        }));
    }

    /** 只在劇情裡出現的同齡夥伴：徽章不掛在他身上（街上那位是大人版） */
    public get storyPeerId(): string | null { return this._peer?.id ?? null; }

    /** 現在可以看的那一則；沒有回 null。onStreet＝目前街上的人（訪客可以當配角） */
    public available(onStreet: readonly string[]): LifeWeek | null {
        if (!this._ready) return null;
        this._peer = null;
        const roster = services().session.roster;
        const pair = lifeWeekYouthPair(this._youths, (id) => roster.find((g) => g.id === id)?.age, 17, (id) => {
            const g = roster.find((x) => x.id === id);
            if (!g) return !services().session.heldPrisonerIds().has(id);
            return g.status !== 'dead' && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard;
        });
        const weeks: LifeWeek[] = [];
        for (const week of this._weeks) {
            if (!isLifeWeekDynamic(week)) weeks.push(week);
            else if (pair) weeks.push(resolveLifeWeekCast(week, pair.youthId, pair.peerId));
        }
        if (pair) this._peer = { id: pair.peerId, age: pair.age };
        const flags = services().session.storyAuthority().meta().flags;
        // 只挑現場掛得上徽章的故事，免得看不到的那則擋住看得到的
        const here = (w: LifeWeek): boolean => Object.keys(w.cast).some((k) => {
            const id = w.cast[k].generalId;
            return id !== this._peer?.id && onStreet.indexOf(id) >= 0;
        });
        const next = nextLifeWeek(weeks.filter((w) => w.requires.maxAge === undefined && here(w)), this._roster(onStreet), flags);
        // 少年故事優先；夥伴在劇情裡視為同齡
        return nextLifeWeek(weeks.filter((w) => w.requires.maxAge !== undefined && here(w)), this._roster(onStreet, this._peer), flags) ?? next;
    }

    public get isOpen(): boolean { return !!this._page; }

    public open(parent: Node, week: LifeWeek): void {
        this.close();
        let play: LifeWeekPlay = startLifeWeek();
        let recorded = false;
        const i18n = services().i18n;
        const ports = {
            t: (key: string, ...args: string[]) => i18n.t(key, ...args),
            genderOf: (id: string) => this._roster([]).genderOf(id),
            nameOf: (id: string) => services().session.roster.find((g) => g.id === id)?.name ?? this._catalog.get(id)?.name ?? id,
            sayText: (id: string, say: LifeWeekSay) => this._sayText(id, say),
            youngArtOf: (id: string) => (this._young.has(id) ? `${id}-young` : null),
        };
        const page = new UxPage(parent, LIFE_WEEK_PAGE, ({ width, height, insets }) => {
            const scene = lifeWeekScene(week, play)!;
            return lifeWeekScreen(width, height, lifeWeekPageView(week, scene, this._art, ports), insets);
        }, (action) => {
            if (action === LIFE_WEEK_LEAVE) { this.close(); return; }
            play = lifeWeekAct(week, play, action);
            page.render();
            const scene = lifeWeekScene(week, play);
            if (scene?.kind === 'ending' && !recorded) {
                recorded = true;
                void this._record(week.id, scene.view.id);
            }
        });
        this._page = page;
        page.show();
        page.render();
    }

    public close(): void {
        const page = this._page;
        if (!page) return;
        this._page = null;
        page.hide();
        if (page.node.isValid) page.node.destroy();
    }

    private async _record(weekId: string, endingId: string): Promise<void> {
        const { api, session } = services();
        const done = await api.cmd('story.trigger', { storyId: lifeWeekStoryId(weekId, endingId), refId: String(session.gameTime.totalSeasonsElapsed) });
        if (isApiFail(done)) { console.warn('[LifeWeek] record failed', done.reason); return; }
        // story.trigger 只改記憶體，接著存檔
        if (session.hasSaveService) await session.save().catch((error) => console.warn('[LifeWeek] save failed', error));
    }

    private _sayText(generalId: string, say: LifeWeekSay): string {
        const { dir, name } = lifeWeekSayFile(say);
        return lifeWeekSayText(this._lines.get(`${dir}/${name}`), generalId, say);
    }

    private _roster(onStreet: readonly string[], peer: { id: string; age: number } | null = null): LifeWeekRoster {
        const { session, i18n } = services();
        const find = (id: string) => session.roster.find((g) => g.id === id);
        return {
            season: session.gameTime.currentSeason,
            owned: (id) => !!find(id),
            available: (id) => {
                const g = find(id);
                if (!g && id === peer?.id) return !session.heldPrisonerIds().has(id);
                // 牢裡的俘虜不能當街上的友人
                if (!g) return onStreet.indexOf(id) >= 0 && !session.heldPrisonerIds().has(id);
                return g.status !== 'dead' && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard;
            },
            hasSay: (id, say) => this._sayText(id, say) !== '',
            ageOf: (id) => (id === peer?.id ? peer.age : find(id)?.age ?? this._catalog.get(id)?.age),
            // 武將資料的性別寫「男／女」
            genderOf: (id) => (['女', 'female'].indexOf((find(id) ?? this._catalog.get(id))?.gender ?? '') >= 0 ? 'female' : 'male'),
            flag: (key) => !!session.storyAuthority().meta().flags[key],
            hasText: (key) => i18n.t(key) !== key,
        };
    }
}
