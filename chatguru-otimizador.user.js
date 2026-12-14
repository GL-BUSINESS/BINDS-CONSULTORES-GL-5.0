// ==UserScript==
// @name         ChatGuru - Ligar Otimizador
// @namespace    ChatGuru - Ligar Otimizador
// @version      2.2
// @match        https://s12.chatguru.app/*
// @grant        none
// @run-at       document-start
// @description  Carregador: roda codigo/chatguru-otimizador.js ANTES da página, da cópia guardada, e busca a versão nova no GitHub para a próxima abertura
// @updateURL    https://raw.githubusercontent.com/GL-BUSINESS/BINDS-CONSULTORES-GL-5.0/main/chatguru-otimizador.user.js
// @downloadURL  https://raw.githubusercontent.com/GL-BUSINESS/BINDS-CONSULTORES-GL-5.0/main/chatguru-otimizador.user.js
// ==/UserScript==

// CARREGADOR DO OTIMIZADOR — diferente dos outros carregadores deste repositório, de propósito.
//
// O otimizador só entrega o principal se rodar ANTES do ChatGuru: o modo produção do Vue e o
// bloqueio dos rastreadores que vêm no HTML não se aplicam com o app já rodando. Os outros
// carregadores baixam o código do GitHub e só então rodam — tarde demais para isso (foi assim que
// o otimizador rodou de 23/09/2026 até a versão 2.2 deste carregador, com `prodMode: 'skipped-late'`).
//
// Então este aqui:
//   1. roda NA HORA a cópia guardada neste navegador (a última que baixou e conferiu), sem rede;
//   2. em segundo plano, baixa codigo/chatguru-otimizador.js do GitHub; se mudou e a sintaxe
//      confere, guarda para a PRÓXIMA abertura.
// Consequência: mudou o código na main, vale no SEGUNDO F5 de cada PC (o primeiro baixa, o segundo
// roda) — e não no primeiro, como nos outros scripts.
// PC que nunca rodou (sem cópia guardada): baixa e roda como antes, tarde, e na abertura seguinte
// já entra cedo.
// Cópia guardada que der erro ao rodar é descartada e marcada: não roda de novo, nem é baixada de
// novo, até o código da main mudar.
//
// SEM ASSINATURA, decisão do dono em 25/09/2026, "desde que só essas 3 contas possam alterar":
// quem escreve na main deste repositório roda código no ChatGuru de todos os consultores, com a
// sessão deles. Hoje escrevem só os 3 Owners da GL-BUSINESS (Base role Read, deploy keys
// desligadas pela organização). Dar escrita a mais alguém é dar isso junto.
(function () {
  'use strict';

  // O otimizador não faz nada dentro de iframe (o código confere isso): nem baixa
  try { if (window.top !== window) return; } catch (e) { return; }

  const NOME = 'chatguru-otimizador';
  const URL = `https://raw.githubusercontent.com/GL-BUSINESS/BINDS-CONSULTORES-GL-5.0/main/codigo/${NOME}.js`;
  // A cópia que roda na abertura. A mesma chave e a mesma forma do carregador antigo ({codigo}),
  // para o PC que já tinha o otimizador entrar cedo desde a primeira abertura com este carregador.
  const GUARDADO = `gl_codigo_${NOME}`;
  // A assinatura da versão que deu erro ao rodar: essa não roda nem é guardada de novo
  const RUIM = `gl_codigo_${NOME}_ruim`;

  function lerLocal(chave) {
    try { return localStorage.getItem(chave); } catch (e) { return null; }
  }
  function gravarLocal(chave, valor) {
    try { localStorage.setItem(chave, valor); return true; } catch (e) { return false; }
  }
  function apagarLocal(chave) {
    try { localStorage.removeItem(chave); } catch (e) { /* sem storage */ }
  }
  function ler() {
    try { return (JSON.parse(lerLocal(GUARDADO)) || {}).codigo || null; } catch (e) { return null; }
  }
  const guardar = (codigo) => gravarLocal(GUARDADO, JSON.stringify({ codigo }));

  // Tamanho + soma: basta para reconhecer "a mesma versão que falhou"
  function assinatura(codigo) {
    let h = 5381;
    for (let i = 0; i < codigo.length; i++) h = ((h << 5) + h + codigo.charCodeAt(i)) | 0;
    return `${codigo.length}:${h >>> 0}`;
  }

  // Só lê o código, sem rodar: erro de sintaxe aparece aqui, antes de a versão ser guardada
  function sintaxeConfere(codigo) {
    try { new Function(codigo); return true; } catch (e) { return !(e instanceof SyntaxError); }
  }

  async function baixar() {
    const ctl = new AbortController();
    const prazo = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(URL, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
      if (r.ok) return await r.text();
      console.warn(`[gl] ${NOME}: o GitHub respondeu HTTP ${r.status}`);
    } catch (e) {
      console.warn(`[gl] ${NOME}: não baixei o código do GitHub`, e);
    } finally {
      clearTimeout(prazo);
    }
    return null;
  }

  // eval indireto: roda no escopo global da página, como o script instalado rodava
  function rodar(codigo, origem) {
    (0, eval)(`${codigo}\n//# sourceURL=gl-${NOME}.js`);
    console.log(`[gl] ${NOME}: rodando o código ${origem}`);
  }

  // Este carregador roda antes de a página existir: o aviso espera o <body>
  function avisar(texto) {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', () => avisar(texto), { once: true });
      return;
    }
    const aviso = document.createElement('div');
    aviso.textContent = texto;
    Object.assign(aviso.style, {
      position: 'fixed', left: '16px', bottom: '16px', zIndex: 2147483000, maxWidth: '380px',
      padding: '8px 12px', background: '#b91c1c', color: '#fff', font: '13px sans-serif',
      borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,.25)',
    });
    document.body.appendChild(aviso);
    setTimeout(() => aviso.remove(), 15000);
  }

  const NAO_CARREGOU = `${NOME} não carregou (GitHub fora do ar ou código com erro): o otimizador está desligado. Avise o TI.`;
  const DEU_ERRO = `${NOME}: o código deu erro ao rodar. Avise o TI.`;

  // ── 1. na hora, antes da página: a cópia guardada ──────────────────────────────────────────────
  let rodou = null;        // o código que rodou nesta abertura
  let quebrou = false;     // rodou e deu erro no meio: nada mais roda por cima nesta abertura

  const guardado = ler();
  if (guardado && assinatura(guardado) !== lerLocal(RUIM)) {
    try {
      rodar(guardado, 'guardado neste navegador');
      rodou = guardado;
    } catch (e) {
      console.error(`[gl] ${NOME}: o código guardado falhou`, e);
      gravarLocal(RUIM, assinatura(guardado));
      apagarLocal(GUARDADO);
      // Erro de sintaxe não chega a rodar nada: dá para rodar a versão baixada logo abaixo.
      // Erro no meio da execução pode ter ligado metade do otimizador: outra por cima duplicaria.
      if (!(e instanceof SyntaxError)) {
        quebrou = true;
        avisar(DEU_ERRO);
      }
    }
  }

  // ── 2. em segundo plano: a versão da main, para a próxima abertura ─────────────────────────────
  (async () => {
    const novo = await baixar();
    if (!novo || assinatura(novo) === lerLocal(RUIM) || !sintaxeConfere(novo)) {
      if (novo) console.warn(`[gl] ${NOME}: a versão do GitHub tem erro; fica a que está`);
      if (!rodou && !quebrou) avisar(NAO_CARREGOU);
      return;
    }
    if (novo === rodou) return;                       // nada mudou
    if (rodou || quebrou) {                           // vale na próxima abertura
      if (guardar(novo)) console.log(`[gl] ${NOME}: versão nova guardada; vale na próxima abertura`);
      return;
    }
    // Nada rodou nesta abertura (PC novo, ou a cópia guardada era a que falhou): roda agora, tarde,
    // e a próxima abertura já entra cedo.
    try {
      rodar(novo, 'do GitHub');
      guardar(novo);
      apagarLocal(RUIM);
    } catch (e) {
      console.error(`[gl] ${NOME}: o código do GitHub falhou`, e);
      gravarLocal(RUIM, assinatura(novo));
      avisar(DEU_ERRO);
    }
  })();
})();
