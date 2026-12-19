/**
 * 看其他道場的本機假資料（PM 12/18「先求有」：資料仍走假資料 port，之後換正式實作）。
 * 六間道場，超過一頁（5 筆）才能試翻頁。
 */
import { DojoVisitStore, LocalFakeDojoSnapshotAdapter } from './DojoSnapshotPort';

export const LOCAL_FAKE_DOJO_IDS: readonly string[] = ['dojo_changshan', 'dojo_wolong', 'dojo_jiangdong', 'dojo_xiliang', 'dojo_hanzhong', 'dojo_jingzhou'];

export function localFakeDojoPort(store?: DojoVisitStore): LocalFakeDojoSnapshotAdapter {
    return new LocalFakeDojoSnapshotAdapter({
        dojo_changshan: { dojoName: '常山趙氏道場', ownerName: '趙雲', pupilName: '七探駕儀', reputation: 2480, generation: 4, visitsToday: 0, visitLimit: 3, level: 5, studentCount: 6 },
        dojo_wolong: { dojoName: '臥龍書院', ownerName: '諸葛亮', pupilName: '黃承彥', reputation: 2310, generation: 3, visitsToday: 0, visitLimit: 3, level: 4, studentCount: 4 },
        dojo_jiangdong: { dojoName: '江東水師營', ownerName: '周瑜', pupilName: '甘寧', reputation: 2190, generation: 2, visitsToday: 0, visitLimit: 3, level: 4, studentCount: 3 },
        dojo_xiliang: { dojoName: '西涼鐵騎營', ownerName: '馬超', pupilName: '龐德', reputation: 2050, generation: 2, visitsToday: 0, visitLimit: 3, level: 3, studentCount: 2 },
        dojo_hanzhong: { dojoName: '漢中兵法坊', ownerName: '法正', pupilName: '楊儀', reputation: 1980, generation: 1, visitsToday: 0, visitLimit: 3, level: 3, studentCount: 2 },
        dojo_jingzhou: { dojoName: '荊州學堂', ownerName: '司馬徽', pupilName: '徐庶', reputation: 1870, generation: 1, visitsToday: 0, visitLimit: 3, level: 2, studentCount: 1 },
    }, undefined, store);
}
