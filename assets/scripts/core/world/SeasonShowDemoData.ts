/**
 * SeasonShowDemoData — 季末演出範例資料（?seasonShowDemo=1 與測試共用），PROG-2-12240。
 * 純資料，不依賴 cc。城市 id 取自 world-geo.v1.json。
 */
import { GradedEvent, RumorRecord } from './SeasonShowTypes';
import { RevealedRumor } from './SeasonShowHeadlines';

function ev(id: string, grade: GradedEvent['grade'], kind: string, cityId: string, actors: string[], magnitude = 0,
    extra: Partial<GradedEvent['event']> = {}): GradedEvent {
    return { event: { id, kind, cityId, actorIds: actors, magnitude, ...extra }, grade, ruleId: 'demo' };
}

export function demoGraded(): GradedEvent[] {
    return [
        ev('d_s1', 'S', 'city_captured', 'xuchang', ['liu_bei', 'cao_cao'], 9, { involvesPlayer: true }),
        ev('d_s2', 'S', 'general_captured', 'xiapi', ['liu_bei', 'cao_cao'], 6, { subjectIds: ['guan_yu'] }),
        ev('d_a1', 'A', 'alliance', 'chengdu', ['liu_bei', 'sun_quan'], 5),
        ev('d_a2_spear', 'A', 'war', 'luoyang', ['cao_cao', 'yuan_shao'], 7),
        ev('d_b1', 'B', 'war', 'ye', ['yuan_shao', 'gongsun_zan'], 6),
        ev('d_b2', 'B', 'marriage', 'jiangzhou', ['sun_quan', 'liu_bei'], 3),
        ev('d_b3', 'B', 'truce', 'changan', ['dong_zhuo', 'ma_teng'], 3),
        ev('d_b4', 'B', 'harvest', 'hanzhong', ['zhang_lu', 'liu_bei'], 2),
        ev('d_b5', 'B', 'disaster', 'pengcheng', ['tao_qian', 'cao_cao'], 4),
        ev('d_b6', 'B', 'war', 'jinyang', ['bing_zhou', 'yuan_shao'], 4),
        ev('d_b7', 'B', 'alliance', 'linzi', ['kong_rong', 'tian_kai'], 2),
        ev('d_b8', 'B', 'unrest', 'wuwei', ['han_sui', 'ma_teng'], 2),
        ev('d_b9', 'B', 'war', 'tianshui', ['ma_teng', 'han_sui'], 5),
        ev('d_c1', 'C', 'raid', 'yanmen', ['xiongnu'], 3, { isPublic: true }),
        ev('d_c2', 'C', 'war', 'zhuo', ['gongsun_zan', 'yuan_shao'], 1, { outcome: 'win' }),
        ev('d_d1', 'D', 'festival', 'chengdu', ['liu_bei'], 0),
    ];
}

export function demoRumors(): RumorRecord[] {
    return [
        { rumorId: 'rumor:9:d_c1', season: 9, truthEventId: 'd_c1', sourceEventId: 'd_c1', distort: null,
            claimedText: 'season_show.rumor.truth', claimedParams: { kind: 'raid', cityId: 'yanmen' }, resolveAtSeason: 11 },
        { rumorId: 'rumor:9:d_c2', season: 9, truthEventId: 'd_c2', sourceEventId: 'd_c2', distort: 'flip',
            claimedText: 'season_show.rumor.flip', claimedParams: { kind: 'war', cityId: 'zhuo' }, resolveAtSeason: 11 },
    ];
}

export function demoRevealed(): RevealedRumor[] {
    return [
        { record: { rumorId: 'rumor:7:old1', season: 7, sourceEventId: 'old1', distort: null, claimedText: 'season_show.rumor.truth',
            claimedParams: {}, resolveAtSeason: 9, verdict: 'confirmed' }, importance: 3 },
        { record: { rumorId: 'rumor:7:old2', season: 7, sourceEventId: 'old2', distort: 'fabricated', claimedText: 'season_show.rumor.fabricated',
            claimedParams: {}, resolveAtSeason: 9, verdict: 'refuted' }, importance: 2 },
    ];
}
