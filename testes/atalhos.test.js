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

// equipes: a ordem em que os scripts carregam nesta página
function abrir(equipes) {
  const cliques = [];
  const ouvintes = [];
  const naTela = [];
  const local = new Map([['id_apresentacao_consultor', APRESENTACAO]]);
  for (const e of Object.keys(LISTAS)) local.set(`gl_binds_${e}`, JSON.stringify(LISTAS[e]));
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
    fetch: async () => ({ status: 200, json: async () => ({ ok: true, equipes: LISTAS }) }),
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
  return { apertar, avisos, ouvintes };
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
