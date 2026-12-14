// Testes do carregador do otimizador (chatguru-otimizador.user.js). Sem dependência:
//   node --test "testes/*.test.js"
// Cada teste monta uma "página" de mentira (localStorage, fetch e document) e roda o carregador
// de verdade dentro dela. O código "do otimizador" aqui é uma linha que anota que rodou.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const CARREGADOR = fs.readFileSync(path.join(RAIZ, 'chatguru-otimizador.user.js'), 'utf8');
const CODIGO_REAL = fs.readFileSync(path.join(RAIZ, 'codigo', 'chatguru-otimizador.js'), 'utf8');
const GUARDADO = 'gl_codigo_chatguru-otimizador';
const RUIM = `${GUARDADO}_ruim`;

const V1 = "registro.push('v1');";
const V2 = "registro.push('v2');";
const SINTAXE_RUIM = "registro.push('torto'; (";
const QUEBRA = "registro.push('quebra'); throw new Error('no meio');";

// github: string (200 com esse corpo) · null (rede fora) · número (esse status HTTP)
function abrir({ local = new Map(), github = null, emIframe = false } = {}) {
  const registro = [];
  const avisos = [];
  const pedidos = [];
  const pagina = {
    registro,
    console: { log() {}, warn() {}, error() {}, info() {} },
    AbortController,
    clearTimeout,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; },
    localStorage: {
      getItem: (k) => (local.has(k) ? local.get(k) : null),
      setItem: (k, v) => { local.set(k, String(v)); },
      removeItem: (k) => { local.delete(k); },
    },
    fetch: async (url) => {
      pedidos.push(url);
      if (github === null) throw new TypeError('rede fora');
      if (typeof github === 'number') return { ok: false, status: github, text: async () => '' };
      return { ok: true, status: 200, text: async () => github };
    },
    document: {
      body: { appendChild: (el) => { avisos.push(el.textContent); } },
      createElement: () => ({ style: {}, remove() {} }),
      addEventListener() {},
    },
  };
  pagina.window = pagina;
  pagina.top = emIframe ? {} : pagina;
  vm.createContext(pagina);
  vm.runInContext(CARREGADOR, pagina);
  // O que rodou ATÉ AQUI rodou na hora, antes de qualquer espera: é o "antes da página"
  const naHora = [...registro];
  const depois = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  const guardado = () => (local.has(GUARDADO) ? JSON.parse(local.get(GUARDADO)).codigo : null);
  return { local, registro, naHora, avisos, pedidos, depois, guardado };
}

const comCopia = (codigo) => new Map([[GUARDADO, JSON.stringify({ codigo })]]);

test('o cabeçalho manda rodar antes da página e a versão passa da 2.1', () => {
  assert.match(CARREGADOR, /^\/\/ @run-at\s+document-start\s*$/m);
  const versao = Number(CARREGADOR.match(/^\/\/ @version\s+([\d.]+)\s*$/m)[1]);
  assert.ok(versao > 2.1, `versão ${versao}: sem passar da 2.1 o Tampermonkey não atualiza`);
  assert.match(CARREGADOR, /^\/\/ @name\s+ChatGuru - Ligar Otimizador\s*$/m);
  assert.match(CARREGADOR, /^\/\/ @namespace\s+ChatGuru - Ligar Otimizador\s*$/m);
});

test('com cópia guardada: roda na hora, sem esperar a rede', async () => {
  const p = abrir({ local: comCopia(V1), github: V1 });
  assert.deepStrictEqual(p.naHora, ['v1']);
  await p.depois();
  assert.deepStrictEqual(p.registro, ['v1'], 'a mesma versão não roda duas vezes');
  assert.strictEqual(p.guardado(), V1);
  assert.deepStrictEqual(p.avisos, []);
});

test('versão nova na main: guarda para a próxima abertura, e nela roda na hora', async () => {
  const p = abrir({ local: comCopia(V1), github: V2 });
  assert.deepStrictEqual(p.naHora, ['v1']);
  await p.depois();
  assert.deepStrictEqual(p.registro, ['v1'], 'a nova não roda por cima da que já rodou');
  assert.strictEqual(p.guardado(), V2);

  const proxima = abrir({ local: p.local, github: V2 });
  assert.deepStrictEqual(proxima.naHora, ['v2']);
  await proxima.depois();
  assert.deepStrictEqual(proxima.registro, ['v2']);
});

test('PC novo, sem cópia: baixa, roda tarde e guarda', async () => {
  const p = abrir({ github: V1 });
  assert.deepStrictEqual(p.naHora, []);
  await p.depois();
  assert.deepStrictEqual(p.registro, ['v1']);
  assert.strictEqual(p.guardado(), V1);
  assert.deepStrictEqual(p.avisos, []);
});

test('GitHub fora do ar: a cópia guardada segura, sem aviso', async () => {
  for (const github of [null, 503]) {
    const p = abrir({ local: comCopia(V1), github });
    assert.deepStrictEqual(p.naHora, ['v1']);
    await p.depois();
    assert.strictEqual(p.guardado(), V1);
    assert.deepStrictEqual(p.avisos, []);
  }
});

test('PC novo com o GitHub fora: avisa que o otimizador está desligado', async () => {
  const p = abrir({ github: null });
  await p.depois();
  assert.deepStrictEqual(p.registro, []);
  assert.strictEqual(p.avisos.length, 1);
  assert.match(p.avisos[0], /não carregou/);
});

test('versão nova com erro de sintaxe: não é guardada, fica a que está', async () => {
  const p = abrir({ local: comCopia(V1), github: SINTAXE_RUIM });
  await p.depois();
  assert.deepStrictEqual(p.registro, ['v1']);
  assert.strictEqual(p.guardado(), V1);
  assert.deepStrictEqual(p.avisos, []);

  const proxima = abrir({ local: p.local, github: SINTAXE_RUIM });
  assert.deepStrictEqual(proxima.naHora, ['v1']);
});

test('versão que quebra ao rodar: roda uma vez, é descartada e não volta até a main mudar', async () => {
  // 1ª abertura: a v1 roda, a que quebra é guardada (a sintaxe dela confere)
  const a = abrir({ local: comCopia(V1), github: QUEBRA });
  await a.depois();
  assert.strictEqual(a.guardado(), QUEBRA);

  // 2ª abertura: ela roda na hora, quebra, some do navegador e fica marcada
  const b = abrir({ local: a.local, github: QUEBRA });
  assert.deepStrictEqual(b.naHora, ['quebra']);
  await b.depois();
  assert.deepStrictEqual(b.registro, ['quebra'], 'nada roda por cima de uma execução pela metade');
  assert.strictEqual(b.guardado(), null);
  assert.ok(b.local.has(RUIM));
  assert.strictEqual(b.avisos.length, 1);
  assert.match(b.avisos[0], /deu erro ao rodar/);

  // 3ª abertura, a main ainda com a versão ruim: ela não roda de novo nem é guardada
  const c = abrir({ local: b.local, github: QUEBRA });
  await c.depois();
  assert.deepStrictEqual(c.registro, []);
  assert.strictEqual(c.guardado(), null);
  assert.match(c.avisos[0], /não carregou/);

  // 4ª abertura, a main consertada: roda (tarde), guarda e limpa a marca
  const d = abrir({ local: c.local, github: V2 });
  await d.depois();
  assert.deepStrictEqual(d.registro, ['v2']);
  assert.strictEqual(d.guardado(), V2);
  assert.ok(!d.local.has(RUIM));

  // 5ª abertura: de volta ao normal, na hora
  const e = abrir({ local: d.local, github: V2 });
  assert.deepStrictEqual(e.naHora, ['v2']);
});

test('dentro de iframe: não roda nem baixa', async () => {
  const p = abrir({ local: comCopia(V1), github: V1, emIframe: true });
  await p.depois();
  assert.deepStrictEqual(p.registro, []);
  assert.deepStrictEqual(p.pedidos, []);
});

test('navegador sem localStorage: funciona como PC novo a cada abertura', async () => {
  const semStorage = { has: () => { throw new Error('bloqueado'); } };
  const p = abrir({ local: semStorage, github: V1 });
  assert.deepStrictEqual(p.naHora, []);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(p.registro, ['v1']);
  assert.deepStrictEqual(p.avisos, []);
});

test('baixa do endereço da main, sem credencial da página', async () => {
  const p = abrir({ github: V1 });
  await p.depois();
  assert.deepStrictEqual(p.pedidos, [
    'https://raw.githubusercontent.com/GL-BUSINESS/BINDS-CONSULTORES-GL-5.0/main/codigo/chatguru-otimizador.js',
  ]);
  assert.match(CARREGADOR, /credentials: 'omit'/);
});

test('o código de verdade do otimizador passa na conferência de sintaxe do carregador', () => {
  assert.doesNotThrow(() => new Function(CODIGO_REAL));
});
