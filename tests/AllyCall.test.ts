import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { allyCallEnabled, allyCallOutcome, pickAllyCall, type AllyCallData } from '../assets/scripts/core/systems/diplomacy/AllyCall';
import { allyCallBody, allyCallResult } from '../assets/scripts/ui/coreux/AllyCallPopup';
import raw from '../assets/resources/data/ally-call-demo.json';

const data = raw as unknown as AllyCallData;

export function createAllyCallSuite(): TestSuite {
    const suite = new TestSuite('AllyCall 盟友邀你出兵');

    suite.test('只有預覽版帶 ?allyDilemma=1 才開', () => {
        assert.equals(false, allyCallEnabled(true, ''));
        assert.equals(false, allyCallEnabled(false, '?allyDilemma=1'));
        assert.equals(true, allyCallEnabled(true, '?allyDilemma=1'));
    });

    suite.test('雙方都友好才算數，否則標示範；滅國的不選', () => {
        const real = pickAllyCall([{ id: 'shu', relation: -5 }, { id: 'wu', relation: 10 }, { id: 'liubiao', relation: 20 }, { id: 'liuzhang', relation: 5 }], data)!;
        assert.equals('liubiao', real.allyId);
        assert.equals(false, real.sample);
        assert.equals(true, pickAllyCall([{ id: 'shu', relation: -5 }, { id: 'wu', relation: 10 }], data)!.sample);
        assert.equals(null, pickAllyCall([{ id: 'shu', relation: 5, fallen: true }, { id: 'wu', relation: 10 }], data));
    });

    suite.test('選之前三種後果都寫出來；結果跟著固定表、夾在邦交範圍內', () => {
        const call = { allyId: 'shu', enemyId: 'wu', allyRelation: 95, enemyRelation: 20, sample: false };
        const body = allyCallBody(call, '蜀', '吳');
        for (const w of ['選出兵：蜀邦交 +15、吳邦交 -20', '選婉拒：蜀邦交 -10、吳邦交 +5', '選居中調停：蜀邦交 -3、吳邦交 -3', '不存檔']) assert.isTrue(body.indexOf(w) >= 0, w);
        const out = allyCallOutcome(call, 'march', data);
        assert.equals(100, out.ally);
        assert.equals(0, out.enemy);
        assert.isTrue(allyCallResult(call, 'march', '蜀', '吳').indexOf('蜀 95 → 100') >= 0);
    });

    suite.test('不寫存檔、不開戰', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'coreux', 'AllyCallPopup.ts'), 'utf8');
        assert.isFalse(/\.save\(|recordRivalDiplomacy|takePendingAlly|inviteAllyAid/.test(src));
    });

    return suite;
}
