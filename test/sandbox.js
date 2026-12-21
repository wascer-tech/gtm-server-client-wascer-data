// Shim das APIs do sandbox do GTM server usadas pelo client, para rodar o
// template.tpl fora do container. Os retornos seguem o que o servidor oficial
// faz, inclusive getCookieValues, que para a execução quando decodifica um
// cookie com %XX partido.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'template.tpl');

function readSection(name) {
  const parts = fs.readFileSync(FILE, 'utf8').split(/^___([A-Z_]+)___\s*$/m);
  return parts[parts.indexOf(name) + 1].trim();
}

function getType(v) {
  if (v === null) return 'null';
  return Array.isArray(v) ? 'array' : typeof v;
}

function quiet(fn) {
  return (...args) => { try { return fn(...args); } catch (e) { return undefined; } };
}

function site(address) {
  const host = quiet((a) => new URL(a.includes('://') ? a : 'https://' + a).hostname)(address);
  if (!host) return undefined;
  const parts = host.split('.');
  return parts.slice(/\.(com|net|org)\.br$/.test(host) ? -3 : -2).join('.');
}

function createSandbox(request = {}) {
  const url = new URL(request.url || '/data', 'https://server.example.com');
  const headers = Object.assign({ host: 'server.example.com' }, request.headers);
  const cookies = request.cookies || {};
  const out = { claimed: false, events: [], cookies: {}, headers: {}, returned: 0, order: [] };
  let clock = 1750000000000;

  const api = {
    JSON: { parse: quiet(JSON.parse), stringify: JSON.stringify },
    Math,
    Object,
    claimRequest: () => { out.claimed = true; },
    computeEffectiveTldPlusOne: site,
    createRegex: quiet((p, f) => new RegExp(p, f)),
    decodeUriComponent: quiet(decodeURIComponent),
    fromBase64: (v) => Buffer.from(v, 'base64').toString('utf8'),
    generateRandom: (min) => min,
    getCookieValues: (name, noDecode) => {
      if (!(name in cookies)) return [];
      return [noDecode ? cookies[name] : decodeURIComponent(cookies[name])];
    },
    getRemoteAddress: () => '203.0.113.1',
    getRequestBody: () => request.body,
    getRequestHeader: (name) => headers[name.toLowerCase()],
    getRequestMethod: () => request.method || 'POST',
    getRequestPath: () => url.pathname,
    getRequestQueryParameters: () => Object.fromEntries(url.searchParams),
    getTimestampMillis: () => clock++,
    getType,
    makeInteger: (v) => Math.trunc(Number(v)),
    makeNumber: Number,
    makeString: String,
    returnResponse: () => { out.returned += 1; out.order.push('response'); },
    runContainer: (event, done) => { out.events.push(event); out.order.push('container'); done(); },
    setCookie: (name, value, options, noEncode) => {
      out.cookies[name] = { value: noEncode ? value : encodeURIComponent(value), options };
    },
    setPixelResponse: () => { out.pixel = true; },
    setResponseBody: (v) => { out.body = v; },
    setResponseHeader: (k, v) => { out.headers[k.toLowerCase()] = v; },
    setResponseStatus: (v) => { out.status = v; },
    testRegex: (re, v) => re.test(v)
  };
  return { api, out };
}

function execute(api, data) {
  const require_ = (name) => {
    if (!(name in api)) throw new Error('API fora do shim: ' + name);
    return api[name];
  };
  new Function('require', 'data', readSection('SANDBOXED_JS_FOR_SERVER'))(require_, data);
}

function run(data, request) {
  const { api, out } = createSandbox(request);
  execute(api, data);
  return out;
}

module.exports = { run, execute, createSandbox, readSection };
