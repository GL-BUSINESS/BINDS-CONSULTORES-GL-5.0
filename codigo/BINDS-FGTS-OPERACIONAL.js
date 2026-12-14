// BINDS-FGTS-OPERACIONAL — o código de verdade do userscript BINDS-FGTS-OPERACIONAL.user.js, que agora é só o carregador.
// Editou aqui e subiu na main: vale no próximo F5 de todo mundo, sem mexer no @version.
// Roda no escopo da página do ChatGuru.

(function () {
    'use strict';

    // Os atalhos desta equipe NÃO moram aqui: são cadastrados no Cliente 360 (Tampermonkeys ›
    // Atalhos de Diálogos) e lidos sem login ao abrir o ChatGuru e a cada 2 minutos.
    const EQUIPE = 'fgts_operacional';
    const LISTA_URL = 'https://gateway-s2.glcapital-ti.net/binds-atalhos';
    const RELER_MS = 2 * 60 * 1000;
    // A última lista boa: vale desde a abertura e segura os atalhos se o servidor cair
    const CACHE_KEY = `gl_binds_${EQUIPE}`;
    // O diálogo de apresentação é de cada consultor, guardado neste navegador: a tecla pede o id
    // na primeira vez, e SHIFT + a tecla troca o id guardado.
    const APRESENTACAO_KEY = 'id_apresentacao_consultor';
    const DIALOGO_ID = /^[0-9a-f]{24}$/i;

    function lerLocal(chave) {
        try { return localStorage.getItem(chave); } catch (e) { return null; }
    }
    function gravarLocal(chave, valor) {
        try { localStorage.setItem(chave, valor); } catch (e) { /* sem storage: só não guarda */ }
    }

    let config = (() => {
        try { return JSON.parse(lerLocal(CACHE_KEY)) || null; } catch (e) { return null; }
    })() || { apresentacao: null, atalhos: [] };

    // DOIS SCRIPTS DE ATALHOS NO MESMO PC ouvem as mesmas teclas, e uma tecla só mandaria dois
    // diálogos ao lead (F4 e F6–F9 existem em mais de uma equipe; a apresentação, em duas). Os
    // scripts se anotam em window.__glBinds, e cada tecla dispara em UM só: o da primeira equipe
    // da prioridade que tem aquela tecla. A regra é a mesma em todo F5, seja qual for a ordem em
    // que os scripts carregam. Tecla que só uma equipe tem continua funcionando como sempre.
    //
    // A PRIORIDADE e os NOMES das equipes vêm do servidor, no bloco `regras` da lista
    // (tampermonkey-api, app/regras.py). O que está escrito aqui é a RESERVA, para quando a lista
    // ainda não veio ou veio sem o bloco. Os dois moram em window.__glBinds, e não em cada script:
    // assim todos os scripts da página enxergam a MESMA ordem no mesmo instante.
    const REGRAS_KEY = 'gl_binds_regras';
    const NOME_DE_EQUIPE = /^[a-z_][a-z0-9_]*$/;
    const rodando = (window.__glBinds = window.__glBinds || { tem: {} });
    rodando.prioridade = rodando.prioridade || ['fgts_operacional', 'clt_operacional', 'fgts', 'clt'];
    rodando.nomes = rodando.nomes || { fgts: 'FGTS', fgts_operacional: 'FGTS Operacional', clt: 'CLT', clt_operacional: 'CLT Operacional' };
    // Cada regra é conferida sozinha: a que vier torta não entra, e fica a que estava.
    function aplicarRegras(r) {
        if (!r || typeof r !== 'object') return;
        if (Array.isArray(r.prioridade) && r.prioridade.length &&
            r.prioridade.every(e => typeof e === 'string' && NOME_DE_EQUIPE.test(e))) {
            rodando.prioridade = r.prioridade;
        }
        if (r.nomes && typeof r.nomes === 'object' && !Array.isArray(r.nomes) && Object.keys(r.nomes).length &&
            Object.keys(r.nomes).every(e => NOME_DE_EQUIPE.test(e) && typeof r.nomes[e] === 'string' && r.nomes[e])) {
            rodando.nomes = r.nomes;
        }
    }
    aplicarRegras((() => { try { return JSON.parse(lerLocal(REGRAS_KEY)); } catch (e) { return null; } })());
    // A mesma equipe duas vezes (o mesmo script instalado em dobro): a segunda cópia não liga
    if (rodando.tem[EQUIPE]) {
        console.warn(`[binds ${EQUIPE}] já há uma cópia destes atalhos rodando nesta página; esta não liga`);
        return;
    }
    rodando.tem[EQUIPE] = tecla => config.apresentacao === tecla || config.atalhos.some(a => a.tecla === tecla);

    // As equipes rodando nesta página, na ordem em que valem (as de fora da prioridade, no fim)
    function equipesRodando() {
        const todas = Object.keys(rodando.tem);
        const ordem = rodando.prioridade;
        return [...ordem.filter(e => todas.includes(e)), ...todas.filter(e => !ordem.includes(e)).sort()];
    }
    const equipeDaTecla = tecla => equipesRodando().find(e => rodando.tem[e](tecla));

    // Avisa uma vez por script que chega: o PC precisa ficar com um só
    function avisarDoisScripts() {
        const equipes = equipesRodando();
        if (equipes.length < 2 || !document.body) return;
        const nome = e => rodando.nomes[e] || e;
        const anterior = document.getElementById('gl-binds-dois-scripts');
        if (anterior) anterior.remove();
        const aviso = document.createElement('div');
        aviso.id = 'gl-binds-dois-scripts';
        aviso.textContent = `Este PC tem mais de um script de atalhos (${equipes.map(nome).join(' e ')}). ` +
            `Tecla repetida entre eles dispara só o de ${nome(equipes[0])}. ` +
            'Avise o TI para deixar só um no Tampermonkey.';
        Object.assign(aviso.style, {
            position: 'fixed', left: '16px', bottom: '16px', zIndex: 2147483000, maxWidth: '380px',
            padding: '8px 12px', background: '#b91c1c', color: '#fff', font: '13px sans-serif',
            borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,.25)',
        });
        document.body.appendChild(aviso);
        setTimeout(() => aviso.remove(), 20000);
    }
    avisarDoisScripts();

    async function buscar() {
        const ctl = new AbortController();
        const prazo = setTimeout(() => ctl.abort(), 5000);
        try {
            const r = await fetch(LISTA_URL, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
            const j = await r.json();
            const minha = j && j.ok && j.equipes && j.equipes[EQUIPE];
            if (!minha || !Array.isArray(minha.atalhos)) throw new Error(`HTTP ${r.status}`);
            config = minha;
            gravarLocal(CACHE_KEY, JSON.stringify(config));
            if (j.regras) {
                aplicarRegras(j.regras);
                gravarLocal(REGRAS_KEY, JSON.stringify(j.regras));
                // O aviso que estiver na tela foi escrito com a ordem e os nomes de antes: refaz
                if (document.getElementById('gl-binds-dois-scripts')) avisarDoisScripts();
            }
        } catch (e) {
            console.warn(`[binds ${EQUIPE}] não li os atalhos do servidor`, e);
        } finally {
            clearTimeout(prazo);
        }
    }

    function dispararClique(seletor) {
        if (typeof $ !== 'undefined') {
            var jqBtn = $(seletor);
            if (jqBtn.length > 0) {
                jqBtn.click();
                return true;
            }
        }
        var jsBtn = document.querySelector(seletor);
        if (jsBtn) {
            jsBtn.click();
            return true;
        }
        return false;
    }

    // Monta o nome da tecla no mesmo formato do cadastro.
    // Ex.: "F7", "CTRL+'", "ALT+G"
    function nomeDaTecla(e) {
        var base = e.key.toUpperCase();

        // A apostrofe muda de lugar conforme o teclado (ABNT2 usa a tecla ao lado
        // do 1, US usa a do lado do ENTER) e as vezes chega como "Dead".
        // Tratamos apostrofe e aspas como a mesma tecla.
        if (base === "'" || base === '"' ||
            (base === 'DEAD' && (e.code === 'Quote' || e.code === 'Backquote'))) {
            base = "'";
        }

        // SHIFT não entra no nome (o cadastro não o conhece); com ele apertado o número vira
        // símbolo ("&" no 7), e o code diz qual tecla física foi.
        if (e.shiftKey && /^Digit\d$/.test(e.code)) base = e.code.slice(5);

        var prefixo = '';
        if (e.ctrlKey || e.metaKey) prefixo += 'CTRL+';
        if (e.altKey) prefixo += 'ALT+';

        return prefixo + base;
    }

    // Pergunta o id da apresentação pessoal e guarda. `atual` já vem preenchido na caixa.
    // Cancelar, ou colar algo que não é id de diálogo, não muda nada.
    function pedirIdApresentacao(titulo, atual) {
        const resposta = prompt(titulo + "\nCole aqui o ID do seu diálogo de Apresentação Pessoal " +
                                "(24 letras e números, o data-dialog-id do botão):", atual || '');
        if (resposta === null) return;
        const id = resposta.trim().toLowerCase();
        if (!DIALOGO_ID.test(id)) {
            alert("Isso não é um id de diálogo do ChatGuru (24 letras e números). Nada foi alterado.");
            return;
        }
        gravarLocal(APRESENTACAO_KEY, id);
        alert("ID salvo! Aperte a tecla de novo para testar.");
    }

    function apresentacaoPessoal(trocar) {
        const idPessoal = lerLocal(APRESENTACAO_KEY);

        // SHIFT + a tecla: trocar o id guardado (o diálogo mudou, ou foi colado errado)
        if (trocar) {
            pedirIdApresentacao("Trocar a apresentação pessoal.", idPessoal);
            return;
        }

        // Primeira vez neste navegador
        if (!idPessoal) {
            pedirIdApresentacao("Configuração inicial.", '');
            return;
        }

        if (dispararClique('button[data-dialog-id="' + CSS.escape(idPessoal) + '"]')) return;

        // Os botões de diálogo estão na tela, mas o dela não: o diálogo foi trocado ou desativado
        // no ChatGuru. Sem botão nenhum (fora de um atendimento) não é isso, e fica quieto.
        if (document.querySelector('button[data-dialog-id]') &&
            confirm("Não achei o botão da sua apresentação pessoal nesta conversa (id " + idPessoal + ").\n" +
                    "Se o diálogo mudou, clique OK para informar o novo id.")) {
            pedirIdApresentacao("Trocar a apresentação pessoal.", idPessoal);
        }
    }

    document.addEventListener('keydown', function (e) {
        const tecla = nomeDaTecla(e);

        // Outro script de atalhos nesta página também tem esta tecla, e é o dele que vale
        if (equipeDaTecla(tecla) !== EQUIPE) return;

        if (config.apresentacao && tecla === config.apresentacao) {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) apresentacaoPessoal(e.shiftKey);
            return;
        }

        const atalho = config.atalhos.find(a => a.tecla === tecla);
        if (!atalho) return;   // tecla sem atalho: passa normal

        // Bloqueia o comando do Chrome (o F6 iria para a barra de endereço, o F1 abriria a ajuda)
        e.preventDefault();
        e.stopPropagation();
        // Tecla segurada não dispara o diálogo de novo: cada disparo é mensagem ao lead
        if (e.repeat) return;

        for (const id of atalho.dialogos || []) {
            if (DIALOGO_ID.test(id) && dispararClique('button[data-dialog-id="' + id + '"]')) break;
        }
    }, true); // O "true" aqui faz o script ouvir a tecla antes de qualquer outra coisa na página

    buscar();
    setInterval(buscar, RELER_MS);
})();
