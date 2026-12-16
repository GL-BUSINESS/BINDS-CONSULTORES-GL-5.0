// ==UserScript==
// @name         ChatGuru - Ligar bot em massa (loop 200 + F5 + filtro por nome)
// @namespace    chatguru-toggle
// @version      2.3
// @match        https://s12.chatguru.app/*
// @grant        none
// @run-at       document-idle
// @description  Carregador: busca o código deste script no servidor da GL a cada abertura da página
// @updateURL    https://tampermonkey.glcapital-ti.net/tampermonkey/publico/instalar/ligar-bot.user.js
// @downloadURL  https://tampermonkey.glcapital-ti.net/tampermonkey/publico/instalar/ligar-bot.user.js
// ==/UserScript==

// gl:carregador ligar-bot
// CARREGADOR — busca o código deste script no servidor da GL a cada abertura da página, e roda.
// O MESMO texto vale em dois lugares: dentro do script instalado no Tampermonkey e, como PONTE, no
// endereço antigo do GitHub, onde os scripts instalados antes de 12/2026 ainda buscam o código.
// Sai do tampermonkey-api (app/scripts/carregador.js, montado por app/codigo.py): não edite a cópia.
(function () {
  'use strict';

  const NOME = 'ligar-bot';
  const URL = 'https://tampermonkey.glcapital-ti.net/tampermonkey/publico/codigo/ligar-bot.js?via=carregador';
  // A última versão que rodou bem neste navegador: vale se o servidor não responder
  const GUARDADO = `gl_tm_${NOME}`;
  // Onde o carregador antigo guardava a dele, na forma {codigo}
  const ANTIGO = 'gl_codigo_' + 'CHATGURU-LIGAR-BOT';
  // Todo carregador (e toda ponte) tem esta marca; código de script não tem
  const MARCA = 'gl:carregador';

  function lerLocal(chave) {
    try { return localStorage.getItem(chave); } catch (e) { return null; }
  }
  function gravarLocal(chave, valor) {
    try { localStorage.setItem(chave, valor); } catch (e) { /* sem storage: só não guarda */ }
  }

  // A reserva é lida JÁ, antes de qualquer espera. Na primeira vez neste navegador ela herda a
  // cópia do carregador antigo — e tem de ser agora: quando este texto roda como ponte, o antigo
  // grava a ponte por cima da cópia dele assim que esta função devolve.
  let reserva = lerLocal(GUARDADO);
  if (!reserva) {
    let antigo = null;
    try { antigo = (JSON.parse(lerLocal(ANTIGO)) || {}).codigo; } catch (e) { /* nada guardado lá */ }
    if (typeof antigo === 'string' && antigo && !antigo.includes(MARCA)) {
      reserva = antigo;
      gravarLocal(GUARDADO, antigo);
    }
  }

  async function baixar() {
    const ctl = new AbortController();
    const prazo = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(URL, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
      if (r.ok) return await r.text();
      console.warn(`[gl] ${NOME}: o servidor respondeu HTTP ${r.status}`);
    } catch (e) {
      console.warn(`[gl] ${NOME}: não baixei o código do servidor`, e);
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

  function avisar(texto) {
    const aviso = document.createElement('div');
    aviso.textContent = texto;
    Object.assign(aviso.style, {
      position: 'fixed', left: '16px', bottom: '16px', zIndex: 2147483000, maxWidth: '380px',
      padding: '8px 12px', background: '#b91c1c', color: '#fff', font: '13px sans-serif',
      borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,.25)',
    });
    (document.body || document.documentElement).appendChild(aviso);
    setTimeout(() => aviso.remove(), 15000);
  }

  (async () => {
    const novo = await baixar();
    if (novo) {
      try {
        rodar(novo, 'do servidor');
        gravarLocal(GUARDADO, novo);
        return;
      } catch (e) {
        console.error(`[gl] ${NOME}: o código do servidor falhou`, e);
        // Erro de sintaxe não chega a rodar nada, então dá para cair na versão guardada. Erro no
        // meio da execução pode já ter ligado metade do script: rodar a velha em cima duplicaria.
        if (!(e instanceof SyntaxError)) {
          avisar(`${NOME}: o código novo deu erro ao rodar. Avise o TI.`);
          return;
        }
      }
    }
    if (reserva && reserva !== novo) {
      try {
        rodar(reserva, 'guardado neste navegador');
        return;
      } catch (e) {
        console.error(`[gl] ${NOME}: o código guardado também falhou`, e);
      }
    }
    avisar(`${NOME} não carregou (servidor fora do ar ou código com erro): este script está desligado. Avise o TI.`);
  })();
})();
