// @spec-source → 快轉跨季的季報也要寄進信箱（上繳、坐大、圍城倒數、欠薪），同一季只寄一次
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { appendSeasonDigest, type SeasonDigestNote } from '../assets/scripts/core/systems/SeasonDigest';

export function createFastForwardSeasonMailSuite(): TestSuite {
    const suite = new TestSuite('FastForwardSeasonMail (快轉季報歸檔)');

    suite.test('只寄最近一年、欠薪跟著該季、重寄不重複', () => {
        services().initialize();
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene') as { LobbyScene: { prototype: object } };
        const session = services().session as unknown as Record<string, unknown>;
        let box: SeasonDigestNote[] = [];
        session.fileSeasonDigest = (notes: SeasonDigestNote[]) => {
            const before = box.length;
            for (const n of notes) box = appendSeasonDigest(box, n);
            return box.length - before;
        };
        session.save = async () => undefined;
        try {
            const scene = Object.assign(Object.create(LobbyScene.prototype), { _seasonArrears: [], _mindPanel: null }) as {
                _fileFastForwardSheets(sheets: unknown[]): void;
            };
            const sheet = (season: number, arrears: string[]) => ({
                season, arrears,
                report: { seasonLabel: `第${season}季`, reports: [], hallMissionLines: [], sections: [{ id: 'actions', title: '本季行動', lines: [`各城上繳 ${season}`] }], onRequestClose: () => undefined },
            });
            const sheets = [1, 2, 3, 4, 5, 6].map((n) => sheet(n, n === 5 ? ['欠薪提醒'] : []));
            scene._fileFastForwardSheets(sheets);
            const ids = () => box.map((n) => n.id).sort().join(',');
            assert.equals('arrears-5,report-3,report-4,report-5,report-6', ids());
            assert.isTrue(box.find((n) => n.id === 'report-6')!.args.join('').includes('各城上繳 6'), '上繳那行沒進信');
            assert.isTrue(box.find((n) => n.id === 'report-5')!.args.join('').includes('欠薪提醒'));
            assert.isFalse(box.find((n) => n.id === 'report-6')!.args.join('').includes('欠薪提醒'));
            scene._fileFastForwardSheets(sheets);
            assert.equals('arrears-5,report-3,report-4,report-5,report-6', ids(), '重寄變多了');
        } finally {
            delete session.fileSeasonDigest;
            delete session.save;
        }
    });

    return suite;
}
