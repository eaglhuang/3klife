/**
 * 劉備（shu）被滅＝流亡，不是消失（總 PM 裁決 12/16）：失去最後一城後，勢力仍在 nationSeats、
 * 判定為流亡君主且指向原州座；之後繼續換季也不會報錯、不會憑空復活。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { exiledLordsOf } from '../../assets/scripts/core/world/ExiledLords';
import { generateSeasonEvents, initialGenState, normalizeGenParams } from '../../assets/scripts/core/world/SeasonEventGenerator';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));

interface Geo { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }>; roads: Array<{ from: string; to: string }> }

export function createLiuBeiExileSuite(): TestSuite {
    const suite = new TestSuite('LiuBeiExile');

    suite.test('劉備被滅走流亡：不在持城名單、仍是流亡君主、州座不變，之後換季不復活不報錯', () => {
        const geo = readJson('world-geo.v1.json') as Geo;
        const seats = (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats;
        assert.isTrue(!!seats.shu, '資料裡劉備有州座');
        const pn: Record<string, string> = {};
        Object.keys(seats).forEach((n) => { if (!pn[seats[n]]) pn[seats[n]] = n; });
        const owner: Record<string, string> = {};
        geo.cities.forEach((c) => { if (pn[c.province]) owner[c.id] = pn[c.province]; });
        // 極端參數＋關閉保護期：逼出滅國，驗證「被滅」這條路走的是流亡
        const doom = normalizeGenParams({
            attack: { pBase: 50, maxPerSeason: 99, maxPerNationPerSeason: 99, minRatio: 0, lastStandMult: 1 },
            protection: { years: 0, minCities: 1 },
        });
        let found = false;
        for (let seed = 1; seed <= 40 && !found; seed++) {
            let st = initialGenState(owner);
            for (let s = 0; s < 60 && !found; s++) {
                const r = generateSeasonEvents({ season: s, seed, cities: geo.cities, roads: geo.roads, state: st, params: doom });
                st = r.state;
                if (r.exiled.indexOf('shu') < 0) continue;
                found = true;
                assert.equals(0, Object.keys(st.cityNation).filter((c) => st.cityNation[c] === 'shu').length, '劉備已無城');
                const lords = exiledLordsOf(seats, geo.cities, st.cityNation);
                const lord = lords.filter((l) => l.nationId === 'shu')[0];
                assert.isTrue(!!lord, '劉備列為流亡君主（沒有消失）');
                assert.equals(seats.shu, lord.seatProvince, '流亡所在州＝原州座');
                for (let k = 1; k <= 8; k++) {
                    const r2 = generateSeasonEvents({ season: s + k, seed, cities: geo.cities, roads: geo.roads, state: st, params: doom });
                    st = r2.state;
                    assert.equals(0, Object.keys(st.cityNation).filter((c) => st.cityNation[c] === 'shu').length, '無城的流亡勢力不會憑空得城');
                    assert.isTrue(exiledLordsOf(seats, geo.cities, st.cityNation).some((l) => l.nationId === 'shu'), '後續季仍是流亡君主');
                }
            }
        }
        assert.isTrue(found, '極端參數下至少有一個種子讓劉備失去全部城');
    });

    return suite;
}
