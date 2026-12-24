import test from 'node:test';
import assert from 'node:assert/strict';

// The page keeps trying while the calculation server isn't up
// (engine-client.js). The server is faked.
const { compute, RETRY } = await import('../../js/engine-client.js');
const { encodeResult } = await import('../../js/engine-codec.js');
Object.assign(RETRY, { totalMs: 600, everyMs: 10, slowMs: 60, healthMs: 50 });

const lines = (...ms) => new Response(ms.map(m => encodeResult(m) + '\n').join(''), { status: 200 });
const good = () => lines({ t: 'session', id: 's' }, { t: 'result', r: { ok: 1 } });
const down = () => { throw new TypeError('Failed to fetch'); };
// plan: what each POST /plan gives, the last one from then on
async function run(plan, health, opts){
  const sent = { plan: 0, health: 0 }, said = [];
  globalThis.fetch = async (url, o) => {
    if (/\/health$/.test(url)){ sent.health++; return health(sent.health, o); }
    return plan[Math.min(sent.plan++, plan.length - 1)](o);
  };
  const r = await compute('plan', {}, Object.assign({ waking: on => said.push(on) }, opts));
  return { r, sent, said };
}
const ok = () => new Response('ok');
const hang = o => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('x', 'AbortError'))));

test('a server that is up: one request, and nothing about starting', async () => {
  const { r, sent, said } = await run([good], ok);
  assert.deepEqual([r, sent, said], [{ ok: 1 }, { plan: 1, health: 0 }, []]);
});

test('a sleeping server: the calculation goes again once it is up', async () => {
  const { r, sent, said } = await run([down, good], n => n < 4 ? down() : ok());
  assert.deepEqual([r, sent, said], [{ ok: 1 }, { plan: 2, health: 4 }, [true, false]]);
});

test('a 502 from the host counts as not up; a hanging health check does not hold it up', async () => {
  const { r, sent } = await run([() => new Response('', { status: 502 }), good], (n, o) => n === 1 ? hang(o) : ok());
  assert.deepEqual(r, { ok: 1 });
  assert.equal(sent.plan, 2);
});

test('a slow answer says the server is starting, and is waited for', async () => {
  const { r, sent, said } = await run([() => new Promise(y => setTimeout(() => y(good()), 150))], ok);
  assert.deepEqual([r, sent.plan, said], [{ ok: 1 }, 1, [true, false]]);
});

test('a server that stays down: an error when time is up, also when it never answers', async () => {
  for (const plan of [down, hang]){
    const t = performance.now(), { r } = await run([plan], down);
    assert.deepEqual(r, { error: 'engine' });
    assert.ok(performance.now() - t < 1500);
  }
});

test('up but unreachable for calculations: a few tries, not endless ones', async () => {
  const { r, sent } = await run([down], ok);
  assert.deepEqual([r, sent.plan], [{ error: 'engine' }, RETRY.maxSends]);
});

test('too many calculations, or one that broke off halfway: not sent again', async () => {
  let x = await run([() => new Response('', { status: 429 })], ok);
  assert.deepEqual([x.r, x.sent.plan], [{ error: 'busy' }, 1]);
  x = await run([() => lines({ t: 'session', id: 's' })], ok);
  assert.deepEqual([x.r, x.sent.plan], [{ error: 'engine' }, 1]);
});

test('a newer calculation calls the waiting off', async () => {
  let stale = false;
  setTimeout(() => { stale = true; }, 50);
  const { r, sent } = await run([down], down, { stale: () => stale });
  assert.deepEqual([r, sent.plan], [{ stale: true }, 1]);
});
