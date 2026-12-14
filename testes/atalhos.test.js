// Testes dos scripts de atalhos (codigo/BINDS-*.js) e dos textos da mensagem pronta. Sem dependência:
//   node --test "testes/*.test.js"
// Cada teste monta uma "página" de mentira e roda nela o código de verdade de um ou mais scripts.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const ler = (arquivo) => fs.readFileSync(path.join(RAIZ, 'codigo', arquivo), 'utf8');
const SCRIPTS = {
  fgts: ler('BINDS-FGTS.js'),
  fgts_operacional: ler('BINDS-FGTS-OPERACIONAL.js'),
  clt: ler('BINDS-CLT.js'),
  clt_operacional: ler('BINDS-CLT-OPERACIONAL.js'),
};

// ids de diálogo de mentira (24 letras e números, como os do ChatGuru)
const id = (n) => n.toString(16).padStart(24, '0');
const APRESENTACAO = id(0xa0);
const LISTAS = {
  fgts: { apresentacao: 'F2', atalhos: [
    { tecla: 'F1', nome: 'delegar clt', dialogos: [id(0x1f1)] },
    { tecla: 'F4', nome: 'Inicio Atendimento', dialogos: [id(0x1f4)] },
  ] },
  fgts_operacional: { apresentacao: 'F2', atalhos: [
    { tecla: 'F4', nome: 'Cancelou tirou a autorização', dialogos: [id(0x2f4)] },
    { tecla: 'F6', nome: 'Continuar atendimento', dialogos: [id(0x2f6)] },
  ] },
  clt: { apresentacao: 'F1', atalhos: [{ tecla: 'F4', nome: 'GERAR LINK AUTORIZA', dialogos: [id(0x3c4)] }] },
  clt_operacional: { apresentacao: null, atalhos: [{ tecla: 'F8', nome: 'CONFIRMAR PGTO', dialogos: [id(0x4c8)] }] },
};

test('os diálogos de mentira são todos diferentes (senão o teste não distingue quem disparou)', () => {
  const ids = Object.values(LISTAS).flatMap((l) => l.atalhos.flatMap((a) => a.dialogos)).concat(APRESENTACAO);
  assert.strictEqual(new Set(ids).size, ids.length);
});

// equipes: a ordem em que os scripts carregam nesta página.
// regras: o bloco `regras` que o servidor manda junto da lista (undefined = servidor que ainda não manda).
// local: o localStorage de uma abertura anterior. semRede: a lista não chega.
function abrir(equipes, { regras, local, semRede = false } = {}) {
  const cliques = [];
  const ouvintes = [];
  const naTela = [];
  if (!local) {
    local = new Map([['id_apresentacao_consultor', APRESENTACAO]]);
    for (const e of Object.keys(LISTAS)) local.set(`gl_binds_${e}`, JSON.stringify(LISTAS[e]));
  }
  const pagina = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    AbortController,
    clearTimeout,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; },
    setInterval: () => 0,
    CSS: { escape: (s) => s },
    localStorage: {
      getItem: (k) => (local.has(k) ? local.get(k) : null),
      setItem: (k, v) => { local.set(k, String(v)); },
    },
    fetch: async () => {
      if (semRede) throw new TypeError('rede fora');
      return { status: 200, json: async () => ({ ok: true, equipes: LISTAS, ...(regras === undefined ? {} : { regras }) }) };
    },
    prompt: () => { throw new Error('não era para perguntar nada'); },
    alert: () => { throw new Error('não era para avisar nada'); },
    confirm: () => { throw new Error('não era para confirmar nada'); },
    document: {
      body: { appendChild: (el) => { naTela.push(el); } },
      addEventListener: (tipo, fn) => { if (tipo === 'keydown') ouvintes.push(fn); },
      createElement: () => {
        const el = { style: {}, id: '', textContent: '', remove() { const i = naTela.indexOf(el); if (i >= 0) naTela.splice(i, 1); } };
        return el;
      },
      getElementById: (x) => naTela.find((el) => el.id === x) || null,
      // Todo diálogo tem botão nesta página: o que se mede é QUANTOS cliques cada tecla dá
      querySelector: (seletor) => {
        const achado = /^button\[data-dialog-id="([0-9a-f]{24})"\]$/.exec(seletor);
        return achado ? { click: () => { cliques.push(achado[1]); } } : null;
      },
    },
  };
  pagina.window = pagina;
  vm.createContext(pagina);
  for (const e of equipes) vm.runInContext(SCRIPTS[e], pagina);

  // Os ouvintes estão todos no document, na captura: o navegador chama cada um, na ordem do registro
  function apertar(key, extra = {}) {
    const antes = cliques.length;
    const evento = { key, code: key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false,
      prevenido: false, preventDefault() { this.prevenido = true; }, stopPropagation() {}, ...extra };
    for (const fn of ouvintes) fn(evento);
    return { cliques: cliques.slice(antes), prevenido: evento.prevenido };
  }
  const avisos = () => naTela.filter((el) => el.id === 'gl-binds-dois-scripts').map((el) => el.textContent);
  // Espera a leitura da lista (a que os scripts fazem ao carregar) terminar
  const depois = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  return { apertar, avisos, ouvintes, depois, local };
}

test('os quatro scripts de atalhos só diferem na linha do nome e na da equipe', () => {
  const base = SCRIPTS.clt.split('\n');
  for (const [equipe, codigo] of Object.entries(SCRIPTS)) {
    const linhas = codigo.split('\n');
    assert.strictEqual(linhas.length, base.length, `${equipe}: número de linhas`);
    const diferentes = linhas.map((l, i) => (l === base[i] ? null : i)).filter((i) => i !== null);
    if (equipe !== 'clt') assert.deepStrictEqual(diferentes, [0, 9], `${equipe}: linhas diferentes`);
    assert.strictEqual(linhas[9], `    const EQUIPE = '${equipe}';`);
  }
});

test('um script só: cada tecla clica no seu diálogo uma vez, e tecla sem atalho passa', () => {
  const p = abrir(['fgts']);
  assert.deepStrictEqual(p.apertar('F4'), { cliques: [id(0x1f4)], prevenido: true });
  assert.deepStrictEqual(p.apertar('F1'), { cliques: [id(0x1f1)], prevenido: true });
  assert.deepStrictEqual(p.apertar('F2'), { cliques: [APRESENTACAO], prevenido: true });
  assert.deepStrictEqual(p.apertar('F9'), { cliques: [], prevenido: false });
  assert.deepStrictEqual(p.apertar('a'), { cliques: [], prevenido: false });
  assert.deepStrictEqual(p.avisos(), []);
});

test('tecla segurada não dispara de novo', () => {
  const p = abrir(['fgts']);
  assert.deepStrictEqual(p.apertar('F4', { repeat: true }).cliques, []);
});

test('dois scripts, tecla repetida nos dois: um clique só, o do operacional, nas duas ordens de carga', () => {
  for (const ordem of [['fgts', 'fgts_operacional'], ['fgts_operacional', 'fgts']]) {
    const p = abrir(ordem);
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x2f4)], `ordem ${ordem}`);
  }
});

test('dois scripts: a tecla que só um deles tem continua funcionando', () => {
  for (const ordem of [['fgts', 'fgts_operacional'], ['fgts_operacional', 'fgts']]) {
    const p = abrir(ordem);
    assert.deepStrictEqual(p.apertar('F1').cliques, [id(0x1f1)], 'F1 só existe no FGTS');
    assert.deepStrictEqual(p.apertar('F6').cliques, [id(0x2f6)], 'F6 só existe no operacional');
    assert.deepStrictEqual(p.apertar('F9'), { cliques: [], prevenido: false });
  }
});

test('dois scripts com a mesma tecla de apresentação: a apresentação sai uma vez', () => {
  const p = abrir(['fgts', 'fgts_operacional']);
  assert.deepStrictEqual(p.apertar('F2').cliques, [APRESENTACAO]);
});

test('equipes diferentes no mesmo PC (FGTS e CLT): vale a ordem fixa, não a ordem de carga', () => {
  for (const ordem of [['fgts', 'clt'], ['clt', 'fgts']]) {
    const p = abrir(ordem);
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x1f4)], `F4, ordem ${ordem}`);
    // F1 é atalho no FGTS e apresentação no CLT: também um clique só
    assert.deepStrictEqual(p.apertar('F1').cliques, [id(0x1f1)], `F1, ordem ${ordem}`);
  }
});

test('dois scripts: aparece o aviso com o nome dos dois e dizendo qual vale', () => {
  const p = abrir(['fgts', 'fgts_operacional']);
  const avisos = p.avisos();
  assert.strictEqual(avisos.length, 1);
  assert.match(avisos[0], /FGTS Operacional e FGTS/);
  assert.match(avisos[0], /dispara só o de FGTS Operacional/);
  assert.match(avisos[0], /Avise o TI/);
});

test('três scripts: um aviso só, com os três', () => {
  const p = abrir(['clt', 'fgts', 'clt_operacional']);
  const avisos = p.avisos();
  assert.strictEqual(avisos.length, 1);
  assert.match(avisos[0], /CLT Operacional e FGTS e CLT/);
});

test('o mesmo script instalado em dobro: a segunda cópia não liga', () => {
  const p = abrir(['fgts', 'fgts']);
  assert.strictEqual(p.ouvintes.length, 1);
  assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x1f4)]);
  assert.deepStrictEqual(p.avisos(), []);
});

test('mensagem pronta: os textos que o consultor lê não falam mais em painel', () => {
  const codigo = ler('CHATGURU-MENSAGEM-PRONTA.js');
  const textosDeTela = codigo.split('\n').filter((l) => !l.trim().startsWith('//') && /['`].*painel/i.test(l));
  assert.deepStrictEqual(textosDeTela, []);
  assert.match(codigo, /Nenhuma mensagem cadastrada no Cliente 360/);
});


// ── as regras vêm do servidor (fase 2 do tampermonkey-api) ─────────────────────────────────────────

const INVERTIDA = { nomes: { fgts: 'Consultores FGTS', fgts_operacional: 'Operacional FGTS', clt: 'CLT', clt_operacional: 'CLT Operacional' },
  prioridade: ['fgts', 'clt', 'fgts_operacional', 'clt_operacional'] };

test('servidor que ainda não manda as regras: vale a reserva escrita no script', async () => {
  const p = abrir(['fgts', 'fgts_operacional']);
  await p.depois();
  assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x2f4)]);
  assert.ok(!p.local.has('gl_binds_regras'));
});

test('a prioridade vem do servidor: muda quem dispara a tecla repetida, nas duas ordens de carga', async () => {
  for (const ordem of [['fgts', 'fgts_operacional'], ['fgts_operacional', 'fgts']]) {
    const p = abrir(ordem, { regras: INVERTIDA });
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x2f4)], 'antes de a lista chegar, a reserva');
    await p.depois();
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x1f4)], `depois, a do servidor (ordem ${ordem})`);
    assert.deepStrictEqual(p.apertar('F6').cliques, [id(0x2f6)], 'tecla que só um tem continua funcionando');
    assert.deepStrictEqual(p.apertar('F2').cliques, [APRESENTACAO], 'a apresentação continua saindo uma vez');
  }
});

test('os nomes e a ordem do aviso acompanham o servidor', async () => {
  const p = abrir(['fgts', 'fgts_operacional'], { regras: INVERTIDA });
  assert.match(p.avisos()[0], /FGTS Operacional e FGTS/);
  await p.depois();
  assert.strictEqual(p.avisos().length, 1, 'um aviso só na tela');
  assert.match(p.avisos()[0], /Consultores FGTS e Operacional FGTS/);
  assert.match(p.avisos()[0], /dispara só o de Consultores FGTS/);
});

test('as regras ficam guardadas: na abertura seguinte valem antes de a lista chegar, e sem rede', async () => {
  const a = abrir(['fgts', 'fgts_operacional'], { regras: INVERTIDA });
  await a.depois();
  assert.deepStrictEqual(JSON.parse(a.local.get('gl_binds_regras')), INVERTIDA);
  const b = abrir(['fgts_operacional', 'fgts'], { local: a.local, semRede: true });
  assert.deepStrictEqual(b.apertar('F4').cliques, [id(0x1f4)]);
  await b.depois();
  assert.deepStrictEqual(b.apertar('F4').cliques, [id(0x1f4)]);
  assert.match(b.avisos()[0], /Consultores FGTS/);
});

test('regra torta do servidor não entra: fica a que estava, e as outras valem', async () => {
  const tortas = [
    { prioridade: 'fgts', nomes: INVERTIDA.nomes },
    { prioridade: [], nomes: INVERTIDA.nomes },
    { prioridade: ['fgts', 7], nomes: INVERTIDA.nomes },
    { prioridade: ['FGTS; drop'], nomes: INVERTIDA.nomes },
  ];
  for (const regras of tortas) {
    const p = abrir(['fgts', 'fgts_operacional'], { regras });
    await p.depois();
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x2f4)], JSON.stringify(regras.prioridade));
    assert.match(p.avisos()[0], /Operacional FGTS e Consultores FGTS/, 'os nomes, que vieram certos, entraram');
  }
  for (const nomes of [null, 'x', [], {}, { fgts: 5 }, { 'FGTS X': 'a' }]) {
    const p = abrir(['fgts', 'fgts_operacional'], { regras: { prioridade: INVERTIDA.prioridade, nomes } });
    await p.depois();
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x1f4)], 'a prioridade, que veio certa, entrou');
    assert.match(p.avisos()[0], /FGTS e FGTS Operacional/, `nomes tortos (${JSON.stringify(nomes)}): fica a reserva`);
  }
  for (const regras of [null, 'x', 5, []]) {
    const p = abrir(['fgts', 'fgts_operacional'], { regras });
    await p.depois();
    assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x2f4)], JSON.stringify(regras));
  }
});

test('equipe que o servidor não lista na prioridade fica no fim, sem sumir', async () => {
  const p = abrir(['clt', 'fgts'], { regras: { prioridade: ['fgts'], nomes: INVERTIDA.nomes } });
  await p.depois();
  assert.deepStrictEqual(p.apertar('F4').cliques, [id(0x1f4)]);
  assert.deepStrictEqual(p.apertar('F1').cliques, [id(0x1f1)]);
});
