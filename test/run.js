// node test/run.js
const assert = require('assert');
const { run, execute, createSandbox, readSection } = require('./sandbox');

const ON = {
  claimData: true, claimDatacollect: true, generateClientId: true, prolongCookies: true,
  responseStatusCode: 200, responseBody: 'timestamp'
};
const post = (body, more) => Object.assign({ body: JSON.stringify(body) }, more);
const set = (more) => Object.assign({}, ON, more);
const FORM = { headers: { 'content-type': 'application/x-www-form-urlencoded' } };

const tests = {
  'evento da Wascer Tag roda o container e devolve o id': () => {
    const r = run(ON, post({ event_name: 'purchase', client_id: '1.2' }, { url: '/data?v=2&event=purchase' }));
    assert.deepStrictEqual([r.claimed, r.status, r.returned, r.events.length], [true, 200, 1, 1]);
    assert.strictEqual(r.events[0].client_id, '1.2');
    assert.strictEqual(JSON.parse(r.body).unique_event_id, r.events[0].unique_event_id);
  },
  'cookie cortado no meio de um caractere não derruba o evento e fica como estava': () => {
    const cut = '%7B%22nome%22%3A%22Jo%C3%A3o%2';
    const r = run(ON, post({ event: 'view_item' }, { cookies: { wascer: cut } }));
    assert.strictEqual(r.events.length, 1);
    assert.strictEqual(r.cookies.wascer.value, cut);
  },
  '_dcid ilegível é trocado por um novo': () => {
    const r = run(ON, post({ event: 'a' }, { cookies: { _dcid: '%E0%A4%A' } }));
    assert.match(r.events[0].client_id, /^dcid\.1\.\d+\.\d+$/);
  },
  'client_id que não é texto não chega ao cookie': () => {
    const r = run(ON, post({ event: 'a', client_id: { a: 1 } }));
    assert.match(r.cookies._dcid.value, /^dcid\./);
  },
  'id temporário da Wascer Tag vale na primeira página': () => {
    assert.strictEqual(run(ON, post({ event: 'a', _dcid_temp: 'dcid.1.5.6' })).events[0].client_id, 'dcid.1.5.6');
  },
  'item nulo sai da lista': () => {
    const r = run(ON, post({ event: 'a', items: [null, { item_id: '2', price: 10.1, quantity: 3 }] }));
    assert.deepStrictEqual([r.events[0].items.length, r.events[0].value, r.events[0].item_id], [1, 30.3, '2']);
  },
  'valor zero informado é mantido': () => {
    assert.strictEqual(run(ON, post({ value: 0, items: [{ price: 5 }] })).events[0].value, 0);
  },
  'corpo ilegível volta 400 com o motivo e não roda tag': () => {
    for (const body of ['{"a":', 'abc', 'null', '1']) {
      const r = run(ON, { body });
      assert.deepStrictEqual([r.status, JSON.parse(r.body).reason, r.events.length, r.returned], [400, 'invalid_body', 0, 1]);
    }
  },
  'requisição sem corpo vira evento': () => {
    assert.strictEqual(run(ON, { url: '/data?event=ping' }).events[0].event_name, 'ping');
  },
  'lista só com a opção ligada': () => {
    const list = post([{ event: 'a' }, null, { event: 'b' }]);
    assert.strictEqual(run(ON, list).status, 400);
    const r = run(set({ acceptMultipleEvents: true }), list);
    assert.deepStrictEqual(r.events.map((e) => e.event_name), ['a', 'b']);
    assert.deepStrictEqual([r.returned, JSON.parse(r.body).length, r.order.join()], [1, 2, 'container,container,response']);
    assert.strictEqual(run(set({ acceptMultipleEvents: true }), post([])).status, 400);
  },
  'path não cadastrado fica para os outros clients': () => {
    const r = run(ON, post({}, { url: '/g/collect' }));
    assert.deepStrictEqual([r.claimed, r.returned], [false, 0]);
  },
  'configuração antiga, só com a lista de paths, atende só a lista': () => {
    const old = { path: [{ path: '/webhook' }] };
    assert.strictEqual(run(old, post({ a: 1 }, { url: '/webhook' })).events.length, 1);
    assert.strictEqual(run(old, post({ a: 1 }, { url: '/data' })).claimed, false);
    assert.deepStrictEqual(run(old, post({ a: 1 }, { url: '/webhook' })).cookies, {});
  },
  'webhook pode receber a resposta antes das tags, /data nunca': () => {
    const early = set({ respondBeforeTags: true });
    assert.strictEqual(run(early, post({}, { url: '/datacollect' })).order.join(), 'response,container');
    assert.strictEqual(run(early, post({})).order.join(), 'container,response');
  },
  'dados do cliente viram user_data': () => {
    const r = run(ON, post({ email: 'a@example.com', phone: '11', firstName: 'Ana', state: 'SP', zip: '01000' }));
    assert.deepStrictEqual(r.events[0].user_data, {
      email_address: 'a@example.com', phone_number: '11',
      address: { first_name: 'Ana', region: 'SP', postal_code: '01000' }
    });
  },
  'formulário com campos aninhados e texto torto': () => {
    const r = run(ON, { ...FORM, body: 'event=lead&c[nome]=Jo%C3%A3o+S&i[0][sku]=1&i[1][sku]=2&t[]=x&cep=01000&total=10.50&ruim=%E0%A4%A&so' });
    const e = r.events[0];
    assert.deepStrictEqual([e.c, e.i, e.t, e.cep, e.total, e.ruim, e.so],
      [{ nome: 'João S' }, [{ sku: 1 }, { sku: 2 }], ['x'], '01000', 10.5, '%E0%A4%A', '']);
  },
  'posição absurda em formulário não cria lista gigante': () => {
    assert.strictEqual(run(ON, { ...FORM, body: 'i[9999]=1' }).events[0].i.length, 1);
  },
  'GET devolve pixel e lê os dados do dtdc': () => {
    const dtdc = Buffer.from(JSON.stringify({ event_name: 'pv' })).toString('base64');
    const r = run(ON, { method: 'GET', url: '/data?dtdc=' + encodeURIComponent(dtdc) });
    assert.deepStrictEqual([r.pixel, r.events[0].event_name, r.events[0].dtdc], [true, 'pv', undefined]);
  },
  'redirecionamento só aceita endereço do mesmo site': () => {
    const c = set({ responseStatusCode: 302, redirectTo: 'https://www.loja.com.br/', lookupForRedirectToParam: true, redirectToQueryParamName: 'to' });
    const go = (to) => run(c, post({}, { url: '/data?to=' + encodeURIComponent(to) })).headers.location;
    assert.strictEqual(go('https://promo.loja.com.br/x'), 'https://promo.loja.com.br/x');
    for (const bad of ['https://example.net/', 'javascript:alert(1)', 'https://example.net\\@www.loja.com.br/', 'https://www.loja.com.br@example.net/']) {
      assert.strictEqual(go(bad), 'https://www.loja.com.br/');
    }
  },
  'cookie vai como None quando a página é de outro site': () => {
    const same = (page) => run(ON, post({ page_location: page })).cookies._dcid.options.samesite;
    assert.deepStrictEqual([same('https://www.example.com/'), same('https://outra.com.br/')], ['Lax', 'None']);
  },
  'preflight responde sem rodar o container': () => {
    const r = run(ON, { method: 'OPTIONS', headers: { origin: 'https://www.loja.com.br' } });
    assert.deepStrictEqual([r.status, r.events.length, r.headers['access-control-allow-origin']], [204, 0, 'https://www.loja.com.br']);
  }
};

// Roda também os cenários do bloco ___TESTS___, os mesmos do editor do GTM.
const [scenarios, setup] = readSection('TESTS').split(/^setup: \|-$/m);
const dedent = (text) => text.replace(/^ {2,4}/gm, '');
scenarios.split(/^- name: /m).slice(1).forEach((block) => {
  const name = block.split('\n')[0];
  tests['GTM: ' + name] = () => {
    const { api } = createSandbox();
    const calls = {};
    const mock = (key, value) => { api[key] = typeof value === 'function' ? value : () => value; };
    const spied = () => Object.fromEntries(Object.entries(api).map(([key, fn]) => [key,
      typeof fn === 'function' && key !== 'Object' ? (...a) => { (calls[key] = calls[key] || []).push(a); return fn(...a); } : fn]));
    const assertThat = (v) => ({ isEqualTo: (x) => assert.deepStrictEqual(v, x), isTrue: () => assert.strictEqual(v, true) });
    const assertApi = (key) => ({
      wasCalled: () => assert(calls[key], key + ' não foi chamado'),
      wasNotCalled: () => assert(!calls[key], key + ' foi chamado'),
      wasCalledWith: (...a) => assert((calls[key] || []).some((c) => JSON.stringify(c) === JSON.stringify(a)), key + ' com ' + a)
    });
    new Function('mock', 'runCode', 'assertThat', 'assertApi', dedent(setup) + '\n' + dedent(block.split('code: |-')[1]))(
      mock, (data) => execute(spied(), data), assertThat, assertApi);
  };
});

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try { test(); console.log('ok    ' + name); } catch (e) { failed += 1; console.log('FALHA ' + name + '\n      ' + e.message); }
}
console.log(`${Object.keys(tests).length - failed} de ${Object.keys(tests).length}`);
process.exit(failed ? 1 : 0);
