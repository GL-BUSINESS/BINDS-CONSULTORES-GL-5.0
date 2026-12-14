// Testes do script das mensagens prontas (codigo/CHATGURU-MENSAGEM-PRONTA.js). Sem dependência:
//   node --test "testes/*.test.js"
// O script de verdade roda numa "página" de mentira: o teclado é uma lista de ouvintes e a tela é uma
// árvore de elementos de mentira, que dá para percorrer e ler. Nada vai à rede.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const CODIGO = fs.readFileSync(path.join(__dirname, '..', 'codigo', 'CHATGURU-MENSAGEM-PRONTA.js'), 'utf8');
const CHAT = '69618f93779949b23f3ede4c';

const MENSAGENS = [
  { id: 1, nome: 'saudações', texto: '{saudacao} {primeiro_nome}, aqui é {consultor}.', tecla: null },
  { id: 2, nome: 'proposta', texto: '{saudacao} {primeiro_nome}! Valor: {valor}. Custo: {custo}. Banco: {banco}.', tecla: 'ALT+1' },
];

// Um elemento de mentira: guarda o que o script põe nele e deixa percorrer os filhos.
function elemento(tag) {
  const el = {
    tag, className: '', textContent: '', value: '', placeholder: '', title: '', hidden: false, disabled: false,
    style: {}, children: [], ouvintes: {}, scrollHeight: 0, selectionEnd: 0, removido: false,
    classList: { toggle() {}, add() {}, remove() {} },
    appendChild(c) { el.children.push(c); return c; },
    append(...cs) { el.children.push(...cs); },
    replaceChildren(...cs) { el.children = cs; },
    addEventListener(tipo, fn) { (el.ouvintes[tipo] = el.ouvintes[tipo] || []).push(fn); },
    attachShadow() { el.raiz = elemento('#raiz'); el.raiz.activeElement = null; return el.raiz; },
    querySelectorAll() { return []; },
    focus() {}, scrollIntoView() {},
    remove() { el.removido = true; },
  };
  return el;
}
const todos = (el) => [el, ...(el.raiz ? todos(el.raiz) : []), ...el.children.flatMap(todos)];

// lista: o que o servidor responde (undefined = rede fora). local: o localStorage de uma abertura anterior.
function abrir({ regras, local = new Map(), semRede = false } = {}) {
  const ouvintes = [];
  const naTela = [];
  const enviados = [];
  const pagina = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    AbortController, clearTimeout, URLSearchParams, Intl, Date,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; },
    innerHeight: 800,
    HTMLButtonElement: class {},   // o script pergunta se o Enter foi num botão
    location: { hash: `#${CHAT}` },
    localStorage: {
      getItem: (k) => (local.has(k) ? local.get(k) : null),
      setItem: (k, v) => { local.set(k, String(v)); },
    },
    fetch: async (url, opcoes) => {
      if (String(url).startsWith('/messages/')) {
        enviados.push(Object.fromEntries(opcoes.body));
        return { ok: true, status: 200, redirected: false, url: 'https://s12.chatguru.app/messages/', text: async () => 'ok' };
      }
      if (semRede) throw new TypeError('rede fora');
      return { ok: true, status: 200, json: async () => ({ ok: true, mensagens: MENSAGENS, ...(regras === undefined ? {} : { regras }) }) };
    },
    document: {
      activeElement: null,
      body: { appendChild: (el) => { naTela.push(el); } },
      createElement: (tag) => elemento(tag),
      getElementById: (x) => (x === 'chat_name' ? { textContent: 'MARIA DA SILVA' } : null),
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    addEventListener: (tipo, fn) => { if (tipo === 'keydown') ouvintes.push(fn); },
  };
  pagina.window = pagina;
  vm.createContext(pagina);
  vm.runInContext(CODIGO, pagina);

  // tecla('F3') · tecla('ALT+1'): monta o evento como o navegador (pelo code, que é o que o script lê)
  function tecla(nome) {
    const partes = nome.split('+');
    const base = partes.pop();
    const code = /^F\d+$/.test(base) ? base : /^\d$/.test(base) ? `Digit${base}` : base.length === 1 ? `Key${base}` : base;
    const e = { key: base, code, ctrlKey: partes.includes('CTRL'), altKey: partes.includes('ALT'), shiftKey: partes.includes('SHIFT'),
      metaKey: false, repeat: false, prevenido: false,
      preventDefault() { e.prevenido = true; }, stopImmediatePropagation() {}, composedPath: () => [{}] };
    for (const fn of ouvintes) fn(e);
    return e.prevenido;
  }
  const menus = () => naTela.filter((h) => !h.removido);
  // Os campos do formulário aberto: {chave: {dicas: [...], valor}}
  function campos() {
    const saida = {};
    for (const rotulo of todos(menus()[0]).filter((el) => el.tag === 'label')) {
      const [nome, entrada] = rotulo.children;
      saida[nome.textContent] = { dicas: nome.children.map((c) => c.textContent), valor: entrada.value };
    }
    return saida;
  }
  const textoFinal = () => todos(menus()[0]).find((el) => el.tag === 'textarea').value;
  function digitar(chave, valor) {
    const rotulo = todos(menus()[0]).find((el) => el.tag === 'label' && el.children[0].textContent === `{${chave}}`);
    rotulo.children[1].value = valor;
    for (const fn of rotulo.children[1].ouvintes.input) fn();
  }
  const depois = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  return { tecla, menus, campos, textoFinal, digitar, depois, local, enviados };
}

test('servidor que ainda não manda as regras: vale a reserva (F3 abre o menu)', async () => {
  const p = abrir();
  await p.depois();
  assert.strictEqual(p.tecla('F4'), false, 'F4 passa: não é tecla de nada');
  assert.strictEqual(p.menus().length, 0);
  assert.strictEqual(p.tecla('F3'), true);
  assert.strictEqual(p.menus().length, 1);
  assert.strictEqual(p.tecla('F3'), true);
  assert.strictEqual(p.menus().length, 0, 'a mesma tecla fecha');
});

test('a tecla do menu vem do servidor', async () => {
  const p = abrir({ regras: { tecla_menu: 'F4' } });
  assert.strictEqual(p.tecla('F3'), true, 'antes de a lista chegar, a reserva');
  p.tecla('F3');
  await p.depois();
  assert.strictEqual(p.tecla('F3'), false, 'depois, o F3 volta a ser uma tecla qualquer');
  assert.strictEqual(p.menus().length, 0);
  assert.strictEqual(p.tecla('F4'), true);
  assert.strictEqual(p.menus().length, 1);
});

test('tecla com modificador também serve de menu', async () => {
  const p = abrir({ regras: { tecla_menu: 'CTRL+ALT+M' } });
  await p.depois();
  assert.strictEqual(p.tecla('F3'), false);
  assert.strictEqual(p.tecla('CTRL+ALT+M'), true);
  assert.strictEqual(p.menus().length, 1);
});

test('tecla de menu torta do servidor não entra: fica o F3', async () => {
  for (const torta of ['A', '', 'f4', 'F13', 'ENTER', 'ALT+', 5, null, ['F4']]) {
    const p = abrir({ regras: { tecla_menu: torta } });
    await p.depois();
    assert.strictEqual(p.tecla('F3'), true, `tecla_menu=${JSON.stringify(torta)}`);
    assert.strictEqual(p.menus().length, 1);
  }
});

test('com a reserva: quais campos entram sozinhos, qual é dinheiro e qual o consultor digita', async () => {
  const p = abrir();
  await p.depois();
  p.tecla('ALT+1');   // o atalho direto da mensagem «proposta»
  const c = p.campos();
  assert.deepStrictEqual(Object.keys(c), ['{saudacao}', '{primeiro_nome}', '{valor}', '{custo}', '{banco}']);
  assert.match(c['{saudacao}'].valor, /^(Bom dia|Boa tarde|Boa noite)$/);
  assert.strictEqual(c['{primeiro_nome}'].valor, 'Maria');
  assert.match(c['{primeiro_nome}'].dicas.join(''), /do ChatGuru, confira/);
  assert.match(c['{valor}'].dicas.join(''), /em reais/);
  assert.deepStrictEqual(c['{custo}'], { dicas: [], valor: '' }, 'custo é campo comum');
  assert.deepStrictEqual(c['{banco}'], { dicas: [], valor: '' });
});

test('os campos automáticos e o prefixo do dinheiro vêm do servidor', async () => {
  const p = abrir({ regras: { automaticos: ['saudacao'], prefixo_dinheiro: 'custo' } });
  await p.depois();
  p.tecla('ALT+1');
  const c = p.campos();
  assert.match(c['{saudacao}'].valor, /^(Bom dia|Boa tarde|Boa noite)$/);
  assert.deepStrictEqual(c['{primeiro_nome}'], { dicas: [], valor: '' }, 'deixou de ser automático: o consultor digita');
  assert.deepStrictEqual(c['{valor}'], { dicas: [], valor: '' }, 'deixou de ser dinheiro');
  assert.match(c['{custo}'].dicas.join(''), /em reais/, 'passou a ser dinheiro');
  p.digitar('custo', '1234,5');
  p.digitar('valor', '1234,5');
  assert.match(p.textoFinal(), /Valor: 1234,5\. Custo: R\$ 1\.234,50\./);
});

test('campo que o servidor diz ser automático mas o script não sabe preencher: fica para digitar', async () => {
  const p = abrir({ regras: { automaticos: ['saudacao', 'banco'] } });
  await p.depois();
  p.tecla('ALT+1');
  const c = p.campos();
  assert.strictEqual(c['{banco}'].valor, '');
  assert.match(c['{banco}'].dicas.join(''), /não achei, digite/);
});

test('regra torta do servidor não entra, e as certas valem', async () => {
  const p = abrir({ regras: { tecla_menu: 'F4', automaticos: 'todos', prefixo_dinheiro: 'R$', placeholder: '(' } });
  await p.depois();
  assert.strictEqual(p.tecla('F4'), true, 'a tecla, que veio certa, entrou');
  p.tecla('F4');
  p.tecla('ALT+1');
  const c = p.campos();
  assert.strictEqual(c['{primeiro_nome}'].valor, 'Maria', 'automáticos tortos: fica a reserva');
  assert.match(c['{valor}'].dicas.join(''), /em reais/, 'prefixo torto: fica a reserva');
  assert.deepStrictEqual(Object.keys(c).length, 5, 'placeholder torto: fica a reserva');
});

test('placeholder que casaria com qualquer texto não entra', async () => {
  for (const torto of ['.*', '(\\w+)', '', 'abc', '\\{[a-z]+\\}']) {
    const p = abrir({ regras: { placeholder: torto } });
    await p.depois();
    p.tecla('ALT+1');
    assert.deepStrictEqual(Object.keys(p.campos()).length, 5, `placeholder=${JSON.stringify(torto)}`);
  }
});

test('as regras ficam guardadas: na abertura seguinte valem antes de a lista chegar, e sem rede', async () => {
  const a = abrir({ regras: { tecla_menu: 'F4', prefixo_dinheiro: 'custo' } });
  await a.depois();
  assert.deepStrictEqual(JSON.parse(a.local.get('mp_lista')).regras, { tecla_menu: 'F4', prefixo_dinheiro: 'custo' });
  const b = abrir({ local: a.local, semRede: true });
  assert.strictEqual(b.tecla('F3'), false);
  assert.strictEqual(b.tecla('F4'), true, 'na hora, sem esperar a rede');
  b.tecla('F4');
  await b.depois();
  b.tecla('ALT+1');
  assert.match(b.campos()['{custo}'].dicas.join(''), /em reais/);
});

test('não envia com campo por preencher; preenchido, envia o texto montado ao chat aberto', async () => {
  const p = abrir();
  await p.depois();
  p.tecla('ALT+1');
  p.tecla('Enter');
  await p.depois();
  assert.deepStrictEqual(p.enviados, [], 'faltam valor, custo e banco');
  p.digitar('valor', '1500');
  p.digitar('custo', '12');
  p.digitar('banco', 'C6');
  p.tecla('Enter');
  await p.depois();
  assert.strictEqual(p.enviados.length, 1);
  assert.strictEqual(p.enviados[0].chat_id, CHAT);
  assert.match(p.enviados[0].message, /^(Bom dia|Boa tarde|Boa noite) Maria! Valor: R\$ 1\.500,00\. Custo: 12\. Banco: C6\.$/);
  assert.strictEqual(p.menus().length, 0, 'o menu fecha depois de enviar');
});
