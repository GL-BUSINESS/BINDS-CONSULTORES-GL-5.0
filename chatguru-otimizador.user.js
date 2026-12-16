// ==UserScript==
// @name         ChatGuru - Ligar Otimizador
// @namespace    ChatGuru - Ligar Otimizador
// @version      2.4
// @match        https://s12.chatguru.app/*
// @grant        none
// @run-at       document-start
// @description  Carregador: busca o código deste script no servidor da GL a cada abertura da página
// @updateURL    https://tampermonkey.glcapital-ti.net/tampermonkey/publico/instalar/otimizador.user.js
// @downloadURL  https://tampermonkey.glcapital-ti.net/tampermonkey/publico/instalar/otimizador.user.js
// ==/UserScript==

// gl:carregador otimizador (cedo)
// CARREGADOR DE QUEM TEM DE RODAR ANTES DA PÁGINA — diferente do carregador comum, de propósito.
//
// Este script só entrega o principal se rodar ANTES do app da página. Baixar e só então rodar é
// tarde demais. Então este aqui:
//   1. roda NA HORA a cópia guardada neste navegador (a última que baixou e conferiu), sem rede;
//   2. em segundo plano, busca o código no servidor da GL; se mudou e a sintaxe confere, guarda para
//      a PRÓXIMA abertura.
// Consequência: mudou o código no servidor, vale no SEGUNDO F5 de cada PC (o primeiro baixa, o
// segundo roda). Cópia guardada que der erro ao rodar é descartada e marcada: não roda de novo, nem
// é guardada de novo, até o código do servidor mudar.
//
// O MESMO texto vale em dois lugares: dentro do script instalado no Tampermonkey e, como PONTE, no
// endereço antigo do GitHub, onde os scripts instalados antes de 12/2026 ainda buscam o código.
// Sai do tampermonkey-api (app/scripts/carregador-cedo.js, montado por app/codigo.py): não edite a cópia.
(function () {
  'use strict';

  // Dentro de iframe o script não faz nada (o código confere isso): nem baixa
  try { if (window.top !== window) return; } catch (e) { return; }

  const NOME = 'otimizador';
  const URL = 'https://tampermonkey.glcapital-ti.net/tampermonkey/publico/codigo/otimizador.js?via=carregador';
  // A cópia que roda na abertura
  const GUARDADO = `gl_tm_${NOME}`;
  // A assinatura da versão que deu erro ao rodar: essa não roda nem é guardada de novo
  const RUIM = `gl_tm_${NOME}_ruim`;
  // Onde o carregador antigo guardava a dele, na forma {codigo}
  const ANTIGO = 'gl_codigo_' + 'chatguru-otimizador';
  // Todo carregador (e toda ponte) tem esta marca; código de script não tem
  const MARCA = 'gl:carregador';
  // Só na ponte: o código do dia em que ela foi gerada. Serve a UMA abertura por PC — a primeira
  // em que o carregador antigo já guardou a ponte no lugar da cópia dele e não há de onde herdar.
  // No script instalado é null.
  const SEMENTE = null;

  function lerLocal(chave) {
    try { return localStorage.getItem(chave); } catch (e) { return null; }
  }
  function gravarLocal(chave, valor) {
    try { localStorage.setItem(chave, valor); return true; } catch (e) { return false; }
  }
  function apagarLocal(chave) {
    try { localStorage.removeItem(chave); } catch (e) { /* sem storage */ }
  }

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

  const NAO_CARREGOU = `${NOME} não carregou (servidor fora do ar ou código com erro): este script está desligado. Avise o TI.`;
  const DEU_ERRO = `${NOME}: o código deu erro ao rodar. Avise o TI.`;

  // ── 1. na hora, antes da página: a cópia guardada ──────────────────────────────────────────────
  // Na primeira vez neste navegador ela vem do carregador antigo (se lá houver código de verdade,
  // e não a ponte) ou, na ponte, da semente.
  let guardado = lerLocal(GUARDADO);
  if (!guardado) {
    let antigo = null;
    try { antigo = (JSON.parse(lerLocal(ANTIGO)) || {}).codigo; } catch (e) { /* nada guardado lá */ }
    guardado = (typeof antigo === 'string' && antigo && !antigo.includes(MARCA)) ? antigo : SEMENTE;
    if (guardado && assinatura(guardado) !== lerLocal(RUIM)) gravarLocal(GUARDADO, guardado);
  }

  let rodou = null;        // o código que rodou nesta abertura
  let quebrou = false;     // rodou e deu erro no meio: nada mais roda por cima nesta abertura

  if (guardado && assinatura(guardado) !== lerLocal(RUIM)) {
    try {
      rodar(guardado, 'guardado neste navegador');
      rodou = guardado;
    } catch (e) {
      console.error(`[gl] ${NOME}: o código guardado falhou`, e);
      gravarLocal(RUIM, assinatura(guardado));
      apagarLocal(GUARDADO);
      // Erro de sintaxe não chega a rodar nada: dá para rodar a versão baixada logo abaixo.
      // Erro no meio da execução pode ter ligado metade do script: outra por cima duplicaria.
      if (!(e instanceof SyntaxError)) {
        quebrou = true;
        avisar(DEU_ERRO);
      }
    }
  }

  // ── 2. em segundo plano: a versão do servidor, para a próxima abertura ─────────────────────────
  (async () => {
    const novo = await baixar();
    if (!novo || assinatura(novo) === lerLocal(RUIM) || !sintaxeConfere(novo)) {
      if (novo) console.warn(`[gl] ${NOME}: a versão do servidor tem erro; fica a que está`);
      if (!rodou && !quebrou) avisar(NAO_CARREGOU);
      return;
    }
    if (novo === rodou) return;                       // nada mudou
    if (rodou || quebrou) {                           // vale na próxima abertura
      if (gravarLocal(GUARDADO, novo)) console.log(`[gl] ${NOME}: versão nova guardada; vale na próxima abertura`);
      return;
    }
    // Nada rodou nesta abertura (PC novo, ou a cópia guardada era a que falhou): roda agora, tarde,
    // e a próxima abertura já entra cedo.
    try {
      rodar(novo, 'do servidor');
      gravarLocal(GUARDADO, novo);
      apagarLocal(RUIM);
    } catch (e) {
      console.error(`[gl] ${NOME}: o código do servidor falhou`, e);
      gravarLocal(RUIM, assinatura(novo));
      avisar(DEU_ERRO);
    }
  })();
})();
