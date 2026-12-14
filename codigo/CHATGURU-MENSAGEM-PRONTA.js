// CHATGURU-MENSAGEM-PRONTA — o código de verdade do userscript CHATGURU-MENSAGEM-PRONTA.user.js, que agora é só o carregador.
// Editou aqui e subiu na main: vale no próximo F5 de todo mundo, sem mexer no @version.
// Roda no escopo da página do ChatGuru.

(function () {
  'use strict';

  // As mensagens NÃO moram aqui: são cadastradas no Cliente 360 (Tampermonkeys › Mensagens prontas) e
  // lidas sem login a cada abertura do menu. Mudou lá, vale na próxima abertura — sem atualizar este script.
  const LISTA_URL = 'https://gateway-s2.glcapital-ti.net/mensagens-prontas';

  // Última lista boa: o menu abre na hora com ela, e ela segura o menu se o servidor cair
  const CACHE_KEY = 'mp_lista';
  // O nome do consultor, digitado uma vez e lembrado neste navegador
  const CONSULTOR_KEY = 'mp_consultor';

  // AS REGRAS TAMBÉM NÃO MORAM AQUI: vêm do servidor, no bloco `regras` da própria lista (tampermonkey-api,
  // app/regras.py) — a tecla do menu, os campos que este script preenche sozinho, o prefixo das chaves de
  // dinheiro e a expressão do placeholder {chave}. Mudou lá, vale na próxima leitura da lista.
  // O que está escrito abaixo é só a RESERVA: vale enquanto a lista não veio (primeira abertura neste
  // navegador) ou se o bloco vier faltando ou torto. Cada regra é conferida sozinha: a que vier torta fica
  // com a reserva, sem derrubar as outras.
  const RESERVA = {
    tecla_menu: 'F3',
    automaticos: ['nome', 'primeiro_nome', 'consultor', 'vendedor', 'saudacao'],
    prefixo_dinheiro: 'valor',
    placeholder: '\\{([A-Za-z_][A-Za-z0-9_]*)\\}',
  };
  // TECLA_MENU: a tecla que abre o menu. AUTOMATICOS: os campos que o script preenche sozinho (o consultor
  // confere e pode corrigir; o resto ele digita). PREFIXO_DINHEIRO: toda chave que começa com ele ({valor},
  // {valor_parcela}…) é dinheiro — o consultor digita o número como quiser e sai "R$ 1.234,56".
  // CHAVE: a expressão do placeholder.
  let TECLA_MENU, AUTOMATICOS, PREFIXO_DINHEIRO, CHAVE;
  const eDinheiro = k => k.startsWith(PREFIXO_DINHEIRO);

  const NOME_DE_CAMPO = /^[a-z_][a-z0-9_]*$/;
  // F1–F12, ou letra/número com pelo menos um modificador (tecla solta dispararia ao digitar). É o formato
  // que o nomeDaTecla daqui produz: CTRL+, ALT+ e SHIFT+, nessa ordem.
  const TECLA_DE_MENU = /^(CTRL\+)?(ALT\+)?(SHIFT\+)?(F([1-9]|1[0-2])|[A-Z0-9])$/;
  const teclaDeMenuValida = t => typeof t === 'string' && TECLA_DE_MENU.test(t) && (/F\d+$/.test(t) || t.includes('+'));
  // Tem de compilar, achar {abc} com o nome no 1º grupo e não casar com texto sem chave nenhuma.
  function placeholderValido(padrao) {
    try {
      const achados = [...'Olá {abc}!'.matchAll(new RegExp(padrao, 'g'))];
      return achados.length === 1 && achados[0][1] === 'abc' && !new RegExp(padrao).test('texto sem chave');
    } catch (e) { return false; }
  }
  function aplicarRegras(r) {
    r = (r && typeof r === 'object') ? r : {};
    TECLA_MENU = teclaDeMenuValida(r.tecla_menu) ? r.tecla_menu : RESERVA.tecla_menu;
    AUTOMATICOS = (Array.isArray(r.automaticos) && r.automaticos.every(k => typeof k === 'string' && NOME_DE_CAMPO.test(k)))
      ? r.automaticos : RESERVA.automaticos;
    PREFIXO_DINHEIRO = (typeof r.prefixo_dinheiro === 'string' && NOME_DE_CAMPO.test(r.prefixo_dinheiro))
      ? r.prefixo_dinheiro : RESERVA.prefixo_dinheiro;
    CHAVE = new RegExp((typeof r.placeholder === 'string' && placeholderValido(r.placeholder))
      ? r.placeholder : RESERVA.placeholder, 'g');
  }

  function lerLocal(chave) {
    try { return localStorage.getItem(chave); } catch (e) { return null; }
  }
  function gravarLocal(chave, valor) {
    try { localStorage.setItem(chave, valor); } catch (e) { /* sem storage: só não lembra */ }
  }

  let cache = (() => {
    try { return JSON.parse(lerLocal(CACHE_KEY)) || null; } catch (e) { return null; }
  })();
  let lista = (cache && Array.isArray(cache.mensagens)) ? cache.mensagens : [];
  // As regras guardadas com a última lista boa valem desde já (a tecla do menu, antes de a lista chegar)
  aplicarRegras(cache && cache.regras);
  let menu = null;      // o menu aberto (estado da tela), ou null
  let enviando = false;
  // Enter segurado depois do envio iria para a caixa de texto do ChatGuru e mandaria o rascunho
  let engolirEnterAte = 0;

  async function buscarLista() {
    const ctl = new AbortController();
    const prazo = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(LISTA_URL, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
      const j = await r.json();
      if (!r.ok || !j.ok || !Array.isArray(j.mensagens)) throw new Error(`HTTP ${r.status}`);
      lista = j.mensagens;
      aplicarRegras(j.regras);
      cache = { em: Date.now(), mensagens: lista, regras: j.regras || null };
      gravarLocal(CACHE_KEY, JSON.stringify(cache));
      return true;
    } catch (e) {
      console.warn('[mp] não li a lista do servidor', e);
      return false;
    } finally {
      clearTimeout(prazo);
    }
  }

  // O chat aberto fica no hash da URL: /chats#69618f93779949b23f3ede4c
  function chatAberto() {
    const id = location.hash.slice(1);
    return /^[0-9a-f]{24}$/i.test(id) ? id : null;
  }

  // Pela tecla física (e.code), não pelo caractere: no Mac o Option+1 digita "¡"
  // e no ABNT2 o AltGr chega como CTRL+ALT, então não dispara o ALT+1.
  function nomeDaTecla(e) {
    const base = e.code ? e.code.replace(/^(Digit|Key|Numpad)/, '') : e.key;
    let prefixo = '';
    if (e.ctrlKey || e.metaKey) prefixo += 'CTRL+';
    if (e.altKey) prefixo += 'ALT+';
    if (e.shiftKey) prefixo += 'SHIFT+';
    return prefixo + base.toUpperCase();
  }

  // ── placeholders ────────────────────────────────────────────────────────────────

  function chavesDe(texto) {
    const vistas = [];
    for (const [, k] of texto.matchAll(CHAVE)) {
      const chave = k.toLowerCase();
      if (!vistas.includes(chave)) vistas.push(chave);
    }
    return vistas;
  }

  // Onde o ChatGuru guarda o nome do chat, no objeto de cada cartão da lista
  const CAMPOS_NOME = ['name', 'nome', 'chat_name', 'contact_name', 'nome_contato', 'display_name'];
  const pareceTelefone = s => /^\+?[\d\s().-]{8,}$/.test(s);

  // O nome como pode ir ao lead, ou '' (o consultor digita). Contato novo chega ao ChatGuru como
  // "Novo Contato! Nome:" — isso nunca vai: sobra só o nome que vier depois, se vier (pedido do
  // dono em 25/09/2026). Telefone e texto sem letra também não são nome.
  function limparNome(bruto) {
    const v = String(bruto || '').replace(/\s+/g, ' ').trim()
      .replace(/^novo contato\s*!?\s*(nome\s*:?)?\s*/i, '').trim();
    if (!v || pareceTelefone(v) || !/\p{L}/u.test(v) || /novo contato/i.test(v)) return '';
    return v.slice(0, 80);
  }

  // O nome ATUAL do lead no ChatGuru: o objeto do chat na lista do app Vue do site
  // (window.testeVueJS.cards — o mesmo que o otimizador usa), que o site mantém em dia pelo
  // websocket; renomeou o chat, a próxima abertura do menu já vem com o nome novo.
  function nomeNoApp(chatId) {
    try {
      const cards = window.testeVueJS && window.testeVueJS.cards;
      const card = cards && cards.find && cards.find(c => c && String(c.id) === chatId);
      if (!card) return '';
      for (const k of CAMPOS_NOME) {
        const v = typeof card[k] === 'string' ? limparNome(card[k]) : '';
        if (v) return v;
      }
    } catch (e) { /* o app do ChatGuru mudou de forma: cai para a tela */ }
    return '';
  }

  // O cabeçalho do chat aberto: <span id="chat_name">NOME DO LEAD</span> — o nome como o
  // ChatGuru mostra agora (elemento conferido no ChatGuru pelo dono em 25/09/2026).
  function nomeNoCabecalho() {
    const cabecalho = document.getElementById('chat_name');
    return cabecalho ? limparNome(cabecalho.textContent) : '';
  }

  // Quem está logado: o link do topo é "Nome Completo | Empresa" — {vendedor} é o que vem antes
  // do "|" (elemento <a href="/user/me" class="… text-muted2 …"> do #nav_top, pedido do dono em
  // 02/10/2026). Volta '' se o layout mudar: o consultor digita.
  function nomeDoVendedor() {
    for (const a of document.querySelectorAll('#nav_top a[href="/user/me"]')) {
      const nome = a.textContent.replace(/\s+/g, ' ').split('|')[0].trim();
      if (nome) return nome.slice(0, 80);
    }
    return '';
  }

  function nomeDoLead(chatId) {
    return nomeNoCabecalho() || nomeNoApp(chatId) || nomeNaTela(chatId);
  }

  // Plano B: o texto do cartão do chat aberto, na lista da esquerda.
  // ⚠ Leitura da tela do ChatGuru: se o layout mudar, volta vazio e o consultor digita.
  function nomeNaTela(chatId) {
    const link = document.querySelector(`a[href*="${chatId}"]`);
    const cartao = link && (link.closest('.cg__card-container') || link);
    if (!cartao) return '';
    const alvo = cartao.querySelector('[class*="name" i], [class*="nome" i], [class*="title" i], strong, b, h1, h2, h3, h4, h5, h6');
    const linhas = ((alvo || cartao).innerText || '').split('\n').map(s => s.trim());
    // Contato sem nome aparece como telefone: isso não é nome
    return linhas.map(limparNome).find(Boolean) || '';
  }

  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  // "512,3" · "512.30" · "1.234,56" · "1234" · "R$ 1.234,56" → "R$ 1.234,56"; o que não der
  // para ler sem chutar (vazio, letra, "1,234", três casas decimais) → null.
  function emReais(bruto) {
    const s = String(bruto || '').replace(/R\$|\s/gi, '');
    if (!/^\d[\d.,]*$/.test(s)) return null;
    const pontos = s.split('.').length - 1, virgulas = s.split(',').length - 1;
    let inteiro = s, decimal = '';
    if (pontos && virgulas) {                    // o último separador é o decimal
      const sep = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
      inteiro = s.slice(0, sep).replace(/[.,]/g, '');
      decimal = s.slice(sep + 1);
    } else if (virgulas === 1) {                 // 512,30
      [inteiro, decimal] = s.split(',');
    } else if (pontos === 1 && s.split('.')[1].length !== 3) {   // 512.30 (1.234 é milhar)
      [inteiro, decimal] = s.split('.');
    } else if (virgulas > 1 || (pontos && virgulas === 0)) {     // 1.234 · 1.234.567 · 1,234,567
      inteiro = s.replace(/[.,]/g, '');
    }
    if (!/^\d+$/.test(inteiro) || !/^\d{0,2}$/.test(decimal)) return null;
    return BRL.format(Number(`${inteiro}.${decimal || '0'}`)).replace(/\u00a0/g, ' ');
  }

  // O que vai no lugar da chave, ou null se falta (vazio ou valor que não deu para ler)
  function valorFinal(k) {
    const v = (menu.valores[k] || '').trim();
    if (!v) return null;
    return eDinheiro(k) ? emReais(v) : v;
  }

  function primeiroNome(nome) {
    const p = (nome || '').trim().split(/\s+/)[0] || '';
    // "MARIA" e "maria" viram "Maria"; "McDonald" fica como está
    return (p === p.toUpperCase() || p === p.toLowerCase())
      ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p;
  }

  function automaticos(chatId) {
    const h = new Date().getHours();
    const nome = chatId ? nomeDoLead(chatId) : '';
    return {
      saudacao: h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite',
      nome,
      primeiro_nome: primeiroNome(nome),
      consultor: lerLocal(CONSULTOR_KEY) || '',
      vendedor: nomeDoVendedor(),
    };
  }

  // ── o menu ──────────────────────────────────────────────────────────────────────

  const CSS = `
    .fundo { position: fixed; inset: 0; z-index: 2147483000; background: rgba(15,23,42,.45);
      display: flex; align-items: flex-start; justify-content: center; padding-top: 8vh;
      font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .caixa { width: min(640px, 92vw); max-height: 84vh; display: flex; flex-direction: column;
      background: #fff; color: #1e293b; border-radius: 10px; overflow: hidden;
      box-shadow: 0 20px 50px rgba(0,0,0,.3); }
    .topo { padding: 12px 14px; border-bottom: 1px solid #e2e8f0; display: grid; gap: 8px; }
    .titulo { font-weight: 600; font-size: 15px; display: flex; align-items: baseline; gap: 8px; }
    .dica { margin-left: auto; color: #94a3b8; font-size: 12px; font-weight: 400; }
    .para { color: #475569; font-size: 12px; }
    .aviso { font-size: 12px; color: #b45309; }
    .aviso:empty { display: none; }
    input { width: 100%; box-sizing: border-box; padding: 7px 10px; border: 1px solid #cbd5e1;
      border-radius: 6px; font: inherit; color: inherit; background: #fff; }
    input:focus { outline: 2px solid #128c7e; border-color: transparent; }
    .lista { overflow-y: auto; padding: 6px; }
    .item { padding: 7px 10px; border-radius: 6px; cursor: pointer; }
    .item.sel { background: #e6f4f1; }
    .nome { font-weight: 600; display: flex; gap: 8px; align-items: baseline; }
    .previa { color: #64748b; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tecla { font: 11px ui-monospace, monospace; border: 1px solid #cbd5e1; border-radius: 4px;
      padding: 0 4px; color: #475569; }
    .vazio { padding: 14px 10px; color: #64748b; }
    /* Tela baixa: a caixa da mensagem encolhe até o mínimo e os campos rolam — o Enviar nunca some */
    .campos { padding: 10px 14px 0; display: grid; gap: 8px; overflow-y: auto; min-height: 64px; }
    label > span { display: block; font-size: 12px; color: #475569; margin-bottom: 2px; }
    .auto { color: #0f766e; }
    .erro { color: #b91c1c; }
    .cab-texto { margin: 10px 14px 0; display: flex; gap: 8px; align-items: baseline;
      font-size: 12px; color: #475569; }
    .cab-texto .editada { color: #b45309; }
    .final { display: block; box-sizing: border-box; width: calc(100% - 28px); margin: 4px 14px 10px;
      padding: 10px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px;
      font: inherit; color: inherit; white-space: pre-wrap; word-break: break-word;
      min-height: 4.5em; max-height: 45vh; overflow-y: auto; resize: vertical; }
    .final:focus { outline: 2px solid #128c7e; border-color: transparent; background: #fff; }
    button.link { margin-left: auto; padding: 0; border: 0; background: none; color: #0f766e;
      font-size: 12px; text-decoration: underline; }
    .rodape { padding: 10px 14px; border-top: 1px solid #e2e8f0; display: flex; gap: 8px; align-items: center; }
    .status { flex: 1; font-size: 12px; color: #64748b; }
    .status.erro { color: #b91c1c; }
    button { font: inherit; padding: 6px 12px; border-radius: 6px; border: 1px solid #cbd5e1;
      background: #fff; color: #1e293b; cursor: pointer; }
    button.enviar { background: #128c7e; color: #fff; border-color: #128c7e; }
    button:disabled { opacity: .5; cursor: default; }
  `;

  function el(tag, classe, texto) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function abrirMenu(direta) {
    const host = el('div');
    const raiz = host.attachShadow({ mode: 'open' });   // o CSS do ChatGuru não entra aqui
    raiz.appendChild(el('style', null, CSS));
    const fundo = el('div', 'fundo');
    const caixa = el('div', 'caixa');
    fundo.appendChild(caixa);
    fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fecharMenu(); });
    raiz.appendChild(fundo);
    document.body.appendChild(host);
    menu = {
      host, raiz, caixa, chatId: chatAberto(), antes: document.activeElement,
      passo: null, filtro: '', sel: 0, visiveis: [], origem: 'guardada', veioDaLista: !direta,
    };
    if (direta) mostrarFormulario(direta); else mostrarLista();
    buscarLista().then((ok) => {
      if (!menu) return;
      menu.origem = ok ? 'servidor' : 'falhou';
      if (menu.passo === 'lista') desenharItens();
    });
  }

  function fecharMenu() {
    if (!menu) return;
    const { host, antes } = menu;
    menu = null;
    host.remove();
    if (antes && antes.focus) antes.focus();
  }

  function mostrarLista() {
    menu.passo = 'lista';
    menu.caixa.replaceChildren();
    const topo = el('div', 'topo');
    const titulo = el('div', 'titulo', 'Mensagens prontas');
    titulo.appendChild(el('span', 'dica', '↑↓ escolhe · Enter abre · Esc fecha'));
    const filtro = el('input');
    filtro.placeholder = 'Filtrar pelo nome ou pelo texto…';
    filtro.value = menu.filtro;
    filtro.addEventListener('input', () => { menu.filtro = filtro.value; menu.sel = 0; desenharItens(); });
    menu.aviso = el('div', 'aviso');
    topo.append(titulo, filtro, menu.aviso);
    menu.listaEl = el('div', 'lista');
    menu.caixa.append(topo, menu.listaEl);
    desenharItens();
    filtro.focus();
  }

  const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function desenharItens() {
    const f = semAcento(menu.filtro.trim());
    menu.visiveis = lista.filter(m => !f || semAcento(`${m.nome} ${m.texto}`).includes(f));
    menu.sel = Math.min(menu.sel, Math.max(menu.visiveis.length - 1, 0));

    const avisos = [];
    if (!menu.chatId) avisos.push('Nenhum chat aberto — dá para ver as mensagens, mas enviar exige um chat aberto.');
    if (menu.origem === 'falhou') {
      avisos.push(cache ? `O servidor não respondeu — lista guardada em ${new Date(cache.em).toLocaleString('pt-BR')}.`
                        : 'Não consegui ler a lista de mensagens.');
    }
    menu.aviso.textContent = avisos.join(' ');

    menu.listaEl.replaceChildren();
    if (!menu.visiveis.length) {
      const vazio = !lista.length
        ? (menu.origem === 'guardada' ? 'Carregando…' : 'Nenhuma mensagem cadastrada no Cliente 360 (Tampermonkeys › Mensagens do F2).')
        : 'Nada com esse filtro.';
      menu.listaEl.appendChild(el('div', 'vazio', vazio));
      return;
    }
    menu.visiveis.forEach((m, i) => {
      const item = el('div', i === menu.sel ? 'item sel' : 'item');
      const nome = el('div', 'nome', m.nome);
      if (m.tecla) nome.appendChild(el('span', 'tecla', m.tecla));
      item.append(nome, el('div', 'previa', m.texto.replace(/\s+/g, ' ')));
      item.addEventListener('mousemove', () => { if (menu.sel !== i) { menu.sel = i; marcarSelecao(); } });
      item.addEventListener('click', () => mostrarFormulario(m));
      menu.listaEl.appendChild(item);
    });
  }

  function marcarSelecao() {
    [...menu.listaEl.children].forEach((n, i) => n.classList.toggle('sel', i === menu.sel));
    const atual = menu.listaEl.children[menu.sel];
    if (atual) atual.scrollIntoView({ block: 'nearest' });
  }

  function mostrarFormulario(m) {
    menu.passo = 'form';
    menu.atual = m;
    menu.chaves = chavesDe(m.texto);
    const auto = automaticos(menu.chatId);
    menu.valores = {};
    menu.editados = new Set();
    menu.entradas = {};
    menu.dicas = {};
    // Só entra sozinho o que o servidor diz que é automático; nome que este script não sabe preencher fica vazio
    for (const k of menu.chaves) menu.valores[k] = AUTOMATICOS.includes(k) ? (auto[k] || '') : '';

    menu.caixa.replaceChildren();
    const topo = el('div', 'topo');
    const titulo = el('div', 'titulo', m.nome);
    titulo.appendChild(el('span', 'dica', `Enter envia · Shift+Enter quebra linha · Esc ${menu.veioDaLista ? 'volta' : 'fecha'}`));
    const para = el('div', 'para', menu.chatId
      ? `Para: ${auto.nome || 'o chat aberto'} (chat …${menu.chatId.slice(-6)})`
      : 'Nenhum chat aberto — abra um chat para enviar.');
    topo.append(titulo, para);
    menu.caixa.appendChild(topo);

    if (menu.chaves.length) {
      const campos = el('div', 'campos');
      for (const k of menu.chaves) {
        const rotulo = el('label');
        const nome = el('span', null, `{${k}}`);
        if (AUTOMATICOS.includes(k)) {
          nome.appendChild(el('span', 'auto', menu.valores[k]
            ? (k === 'nome' || k === 'primeiro_nome' ? ' · do ChatGuru, confira' : ' · automático, confira')
            : k === 'consultor' ? ' · digite uma vez, fica lembrado' : ' · não achei, digite'));
        }
        // Dinheiro: a dica mostra como vai sair (atualizar a refaz)
        if (eDinheiro(k)) nome.appendChild(menu.dicas[k] = el('span', 'auto'));
        const entrada = el('input');
        if (eDinheiro(k)) entrada.inputMode = 'decimal';
        entrada.value = menu.valores[k];
        entrada.addEventListener('input', () => {
          menu.valores[k] = entrada.value;
          menu.editados.add(k);
          aplicarCampo(k);
          // Corrigiu o nome: o primeiro nome acompanha, se ninguém mexeu nele
          if (k === 'nome' && 'primeiro_nome' in menu.valores && !menu.editados.has('primeiro_nome')) {
            menu.valores.primeiro_nome = primeiroNome(entrada.value);
            menu.entradas.primeiro_nome.value = menu.valores.primeiro_nome;
            aplicarCampo('primeiro_nome');
          }
          atualizar();
        });
        menu.entradas[k] = entrada;
        rotulo.append(nome, entrada);
        campos.appendChild(rotulo);
      }
      menu.caixa.appendChild(campos);
    }

    // A prévia é editável: o consultor ajusta o texto antes de enviar (pedido do dono em 30/09/2026).
    // Os campos continuam valendo depois da edição — ver aplicarCampo.
    const cab = el('div', 'cab-texto');
    menu.rotuloTexto = el('span', null);
    menu.refazer = el('button', 'link', 'Voltar ao modelo');
    menu.refazer.title = 'Desfaz o que foi escrito à mão no texto';
    menu.refazer.addEventListener('click', () => { refazerDoModelo(); atualizar(); menu.final.focus(); });
    cab.append(menu.rotuloTexto, menu.refazer);
    menu.final = el('textarea', 'final');
    menu.final.spellcheck = true;
    menu.final.addEventListener('input', () => {
      acompanharEdicao();
      if (!menu.editado) marcarEditado(true);
      ajustarAltura();
      conferir();
    });
    menu.caixa.append(cab, menu.final);

    const rodape = el('div', 'rodape');
    menu.status = el('div', 'status');
    const voltar = el('button', null, menu.veioDaLista ? 'Voltar' : 'Fechar');
    voltar.addEventListener('click', () => (menu.veioDaLista ? mostrarLista() : fecharMenu()));
    menu.botao = el('button', 'enviar', 'Enviar');
    menu.botao.addEventListener('click', enviar);
    rodape.append(menu.status, voltar, menu.botao);
    menu.caixa.appendChild(rodape);

    refazerDoModelo();
    atualizar();
    const vazia = menu.chaves.find(k => !menu.valores[k]);
    (vazia ? menu.entradas[vazia] : menu.botao).focus();
  }

  // O texto da caixa e, dentro dele, o trecho de cada {chave} (menu.trechos: {k, bruto, a, b},
  // em ordem). Cada campo reescreve só o seu trecho, mesmo depois de o consultor editar o resto
  // à mão — a 1ª versão travava os campos na edição, e um {valor} ainda vazio deixava o Enviar
  // desligado sem saída (30/09/2026). Trecho que o consultor reescreve por dentro vira dele.
  function refazerDoModelo() {
    const modelo = menu.atual.texto;
    let texto = '', pos = 0;
    menu.trechos = [];
    for (const achado of modelo.matchAll(CHAVE)) {
      texto += modelo.slice(pos, achado.index);
      const v = valorFinal(achado[1].toLowerCase()) ?? achado[0];
      menu.trechos.push({ k: achado[1].toLowerCase(), bruto: achado[0], a: texto.length, b: texto.length + v.length });
      texto += v;
      pos = achado.index + achado[0].length;
    }
    menu.final.value = menu.textoAntes = texto + modelo.slice(pos);
    marcarEditado(false);
  }

  // O que falta ou não deu para ler volta a ser {chave} no texto
  function aplicarCampo(k) {
    const v = valorFinal(k);
    let texto = menu.final.value, desvio = 0;
    for (const t of menu.trechos) {
      t.a += desvio; t.b += desvio;
      if (t.k !== k) continue;
      const novo = v ?? t.bruto;
      texto = texto.slice(0, t.a) + novo + texto.slice(t.b);
      desvio += novo.length - (t.b - t.a);
      t.b = t.a + novo.length;
    }
    menu.final.value = menu.textoAntes = texto;
  }

  // Depois de cada edição à mão: acha o pedaço que mudou (termina no cursor) e acerta a posição
  // dos trechos; trecho mexido por dentro sai da lista e o campo deixa de mudá-lo.
  function acompanharEdicao() {
    const antes = menu.textoAntes, agora = menu.final.value;
    const menor = Math.min(antes.length, agora.length);
    const limite = Math.min(menor, agora.length - menu.final.selectionEnd);
    let fim = 0, ini = 0;
    while (fim < limite && antes[antes.length - 1 - fim] === agora[agora.length - 1 - fim]) fim++;
    while (ini < menor - fim && antes[ini] === agora[ini]) ini++;
    const fimAntes = antes.length - fim, desvio = agora.length - antes.length;
    menu.trechos = menu.trechos.filter((t) => {
      if (t.b <= ini) return true;
      if (t.a >= fimAntes) { t.a += desvio; t.b += desvio; return true; }
      return false;
    });
    menu.textoAntes = agora;
  }

  // Depois de mexer num campo: a dica do dinheiro, a altura da caixa e o que falta
  function atualizar() {
    for (const [k, dica] of Object.entries(menu.dicas)) {
      const v = valorFinal(k);
      dica.textContent = v !== null ? ` · sai como ${v}` : menu.valores[k].trim() ? ' · não entendi o valor' : ' · em reais';
      dica.className = v === null && menu.valores[k].trim() ? 'erro' : 'auto';
    }
    ajustarAltura();
    conferir();
  }

  function marcarEditado(sim) {
    menu.editado = sim;
    menu.rotuloTexto.className = sim ? 'editada' : '';
    menu.rotuloTexto.textContent = sim
      ? 'Mensagem editada à mão — os campos acima continuam valendo'
      : 'Mensagem — dá para editar o texto antes de enviar';
    menu.refazer.hidden = !sim;
  }

  function ajustarAltura() {
    const t = menu.final;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight + 2, innerHeight * 0.45)}px`;
  }

  // O que ainda está como {chave} no texto que vai sair: valor vazio, ilegível ou deixado na edição
  const faltando = () => chavesDe(menu.final.value);

  function conferir() {
    const faltam = faltando();
    const texto = menu.final.value;
    // {chave} que o campo ainda controla (preencher resolve) × escrita ou deixada à mão no texto
    const doCampo = k => menu.trechos.some(t => t.k === k && texto.slice(t.a, t.b) === t.bruto);
    const vazios = faltam.filter(k => doCampo(k) && !(menu.valores[k] || '').trim());
    const ilegiveis = faltam.filter(k => doCampo(k) && (menu.valores[k] || '').trim());
    const soltos = faltam.filter(k => !doCampo(k));
    const chaves = ks => ks.map(k => `{${k}}`).join(', ');
    const aviso = !texto.trim() ? 'A mensagem está vazia.'
      : [vazios.length ? `Falta preencher: ${chaves(vazios)}` : '',
         ilegiveis.length ? `Valor que não entendi: ${chaves(ilegiveis)} (ex.: 1.234,56)` : '',
         soltos.length ? `Troque ou apague no texto: ${chaves(soltos)}` : ''].filter(Boolean).join(' · ');
    menu.botao.disabled = !podeEnviar();
    avisar(aviso, ilegiveis.length > 0 || soltos.length > 0);
  }

  const podeEnviar = () => !enviando && !!menu.chatId && !!menu.final.value.trim() && !faltando().length;

  function avisar(texto, erro) {
    menu.status.textContent = texto;
    menu.status.classList.toggle('erro', !!erro);
  }

  async function enviar() {
    if (!menu || menu.passo !== 'form' || enviando || menu.botao.disabled) return;
    if (chatAberto() !== menu.chatId) return avisar(`O chat aberto mudou — feche (Esc) e abra o ${TECLA_MENU} de novo.`, true);
    // Sai o que está na caixa, com a edição do consultor
    const texto = menu.final.value.trim();
    const atual = menu;
    enviando = true;
    atual.botao.disabled = true;
    avisar('Enviando…');
    try {
      const r = await fetch('/messages/', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: new URLSearchParams({
          chat_id: atual.chatId,
          message: texto,
          reply_msg_id: '',
          send_datetime: '',
        }),
      });
      const resposta = await r.text();
      console.log('[mp] POST /messages/', r.status, r.url, resposta);
      // Sessão vencida: o ChatGuru redireciona para /login e devolve 200 com a página
      if (r.redirected || r.url.includes('/login')) {
        if (menu === atual) avisar('Mensagem NÃO enviada: sessão expirada. Entre de novo no ChatGuru.', true);
      } else if (!r.ok) {
        if (menu === atual) avisar(`Mensagem NÃO enviada: erro ${r.status}.`, true);
      } else {
        if (atual.valores.consultor) gravarLocal(CONSULTOR_KEY, atual.valores.consultor.trim());
        engolirEnterAte = Date.now() + 600;
        if (menu === atual) fecharMenu();   // a mensagem aparece no próprio chat
      }
    } catch (e) {
      console.error('[mp] POST /messages/ falhou', e);
      if (menu === atual) avisar('Erro de rede — confira no chat se a mensagem saiu antes de enviar de novo.', true);
    } finally {
      enviando = false;
      // Só o botão: redesenhar apagaria o erro que acabou de aparecer
      if (menu === atual) atual.botao.disabled = !podeEnviar();
    }
  }

  // ── o teclado ───────────────────────────────────────────────────────────────────

  function parar(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  // Com o menu aberto, NENHUMA tecla chega ao ChatGuru nem aos BINDS (senão um F3 aqui
  // dispararia um diálogo). Digitar continua funcionando: parar a propagação não cancela a tecla.
  function teclaNoMenu(e) {
    e.stopImmediatePropagation();
    const nome = nomeDaTecla(e);
    if (nome === TECLA_MENU) {
      parar(e);
      if (!e.repeat) fecharMenu();   // tecla do menu segurada não fecha o menu que acabou de abrir
      return;
    }
    if (e.key === 'Escape') {
      parar(e);
      return menu.passo === 'form' && menu.veioDaLista ? mostrarLista() : fecharMenu();
    }
    if (e.key === 'Tab') {
      // O foco fica no menu: fora dele, o que se digitasse iria para o ChatGuru, atrás
      const focaveis = [...menu.raiz.querySelectorAll('input, textarea, button:not(:disabled):not([hidden])')];
      const n = focaveis.length;
      if (n) {
        parar(e);
        const i = focaveis.indexOf(menu.raiz.activeElement);
        focaveis[((i < 0 ? -1 : i) + (e.shiftKey ? n - 1 : 1) + n) % n].focus();
      }
      return;
    }
    if (menu.passo === 'lista') {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        parar(e);
        const n = menu.visiveis.length;
        if (n) { menu.sel = (menu.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; marcarSelecao(); }
      } else if (e.key === 'Enter') {
        parar(e);
        if (menu.visiveis[menu.sel]) mostrarFormulario(menu.visiveis[menu.sel]);
      }
    } else if (e.key === 'Enter' && !e.shiftKey) {
      // Enter num botão é o clique dele (Voltar/Fechar); no resto, envia. Shift+Enter passa:
      // na caixa da mensagem é a quebra de linha, como no ChatGuru.
      if (e.composedPath()[0] instanceof HTMLButtonElement) return;
      parar(e);
      enviar();
    }
  }

  // Na captura da WINDOW: roda antes dos BINDS, que ouvem na captura do document —
  // é o que tira deles a tecla do menu enquanto este script estiver instalado.
  window.addEventListener('keydown', (e) => {
    if (menu) return teclaNoMenu(e);
    if (e.key === 'Enter' && Date.now() < engolirEnterAte) return parar(e);
    const nome = nomeDaTecla(e);
    if (nome === TECLA_MENU) {
      parar(e);
      if (!e.repeat) abrirMenu();
      return;
    }
    const direta = lista.find(m => m.tecla && m.tecla === nome);
    if (direta) {
      parar(e);
      if (!e.repeat) abrirMenu(direta);
    }
  }, true);
  for (const tipo of ['keypress', 'keyup']) {
    window.addEventListener(tipo, (e) => { if (menu) e.stopImmediatePropagation(); }, true);
  }

  buscarLista();   // já na carga: os atalhos diretos dependem da lista
})();
