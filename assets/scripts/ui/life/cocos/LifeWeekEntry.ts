// @spec-source → 一週劇情資料格式（1226-f）§5、§6；spec-1228a
/**
 * LifeWeekEntry — 一週劇情在大街的入口與整頁播放（薄接線：規則在 core/life，版面在 ui/coreux）。
 * 一次看完；中途離開從頭看。看到結局就記旗標（story.trigger → 既有 storyMeta），不加存檔欄位。
 */
import { Node } from 'cc';
import {
    lifeWeekSayFile, lifeWeekSays, lifeWeekSayText, normalizeLifeWeek,
    type LifeWeek, type LifeWeekRoster, type LifeWeekSay,
} from '../../../core/life/LifeWeek';
import {
    lifeWeekAct, lifeWeekScene, lifeWeekStoryId, nextLifeWeek, startLifeWeek, type LifeWeekPlay,
} from '../../../core/life/LifeWeekPlay';
import { isCaptive } from '../../../core/systems/GeneralCaptivity';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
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

    /** 現在可以看的那一則；沒有回 null。onStreet＝目前街上的人（訪客可以當配角） */
    public available(onStreet: readonly string[]): LifeWeek | null {
        if (!this._ready) return null;
        return nextLifeWeek(this._weeks, this._roster(onStreet), services().session.storyAuthority().meta().flags);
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

    private _roster(onStreet: readonly string[]): LifeWeekRoster {
        const { session, i18n } = services();
        const find = (id: string) => session.roster.find((g) => g.id === id);
        return {
            season: session.gameTime.currentSeason,
            owned: (id) => !!find(id),
            available: (id) => {
                const g = find(id);
                // 牢裡的俘虜不能當街上的友人
                if (!g) return onStreet.indexOf(id) >= 0 && !session.heldPrisonerIds().has(id);
                return g.status !== 'dead' && !isCaptive(g) && !(g as { isMentorCard?: boolean }).isMentorCard;
            },
            hasSay: (id, say) => this._sayText(id, say) !== '',
            ageOf: (id) => find(id)?.age ?? this._catalog.get(id)?.age,
            // 武將資料的性別寫「男／女」
            genderOf: (id) => (['女', 'female'].indexOf((find(id) ?? this._catalog.get(id))?.gender ?? '') >= 0 ? 'female' : 'male'),
            flag: (key) => !!session.storyAuthority().meta().flags[key],
            hasText: (key) => i18n.t(key) !== key,
        };
    }
}
