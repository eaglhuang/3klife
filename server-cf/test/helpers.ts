/** 測試共用：固定時鐘、固定亂數、假身分驗證（doc_spec_1621 第 5 章替身）。 */
import type { Clock, RandomSource } from '../src/clock';
import type { IdentityVerifier, LinkProvider } from '../src/auth/identity';
import type { WorkerDeps } from '../src/worker';

export class FakeClock implements Clock {
    constructor(public t = Date.UTC(2026, 11, 12, 6, 0, 0)) {}
    now(): number {
        return this.t;
    }
    advance(ms: number): void {
        this.t += ms;
    }
}

export function fixedRandom(...values: number[]): RandomSource {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
}

/** credential 格式：`ok:<subject>` 通過，其他都不通過 */
export class FakeIdentity implements IdentityVerifier {
    async verify(provider: LinkProvider, credential: string) {
        if (provider === 'google' && credential.startsWith('ok:')) return { ok: true as const, subject: credential.slice(3) };
        return { ok: false as const, reason: 'fake' };
    }
}

export function deps(clock = new FakeClock(), random: RandomSource = () => 0.5): WorkerDeps {
    return { clock, random, identity: new FakeIdentity() };
}

let n = 0;
export function uniq(prefix: string): string {
    n += 1;
    return `${prefix}-${Date.now().toString(36)}-${n}-${Math.random().toString(36).slice(2, 8)}`;
}

export function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
    return new Request(`https://api.test${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', ...headers },
        body: JSON.stringify(body),
    });
}
