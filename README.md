# BINDS-CONSULTORES-GL-5.0

Userscripts (Tampermonkey) do ChatGuru da equipe.

Em 23/10/2026 entrou aqui um script do **New Corban** (`NEWCORBAN-COLETOR`) e **saiu no mesmo
dia**: ele roda na aba do bureau, com a sessão de consulta do consultor, e quem escreve neste
repositório passaria a alcançar essa sessão. O código dele agora é servido pelo gateway da GL,
autenticado por consultor, e vive no repositório privado `GL-BUSINESS/coletor-api`. Este
repositório voltou a ser só do ChatGuru.

## Como funciona desde 25/09/2026

Cada `*.user.js` daqui é só um **carregador**, instalado uma vez em cada PC e que não muda mais
(quando muda, sobe o `@version` e o Tampermonkey atualiza sozinho).
Toda vez que o ChatGuru abre, ele baixa o código de verdade em `codigo/<NOME>.js` e roda.

- Mudou `codigo/<NOME>.js` na `main`: vale no próximo F5 de todo mundo (o GitHub guarda cópia
  por até 5 min). Não precisa mexer no `@version`.
- GitHub fora do ar, ou código novo com erro de sintaxe: roda a última versão que funcionou,
  guardada no navegador.
- PC que nunca rodou e não consegue baixar: mostra um aviso vermelho no canto da tela.

### A exceção: o otimizador roda da cópia guardada

O otimizador só entrega o principal (modo produção do Vue, bloqueio dos rastreadores que vêm no
HTML) se rodar **antes** do ChatGuru. Baixar do GitHub e só então rodar é tarde demais — foi assim que
ele rodou de 23/09/2026 até a versão 2.2 do carregador, com `__cgTurbo.stats.prodMode` em `skipped-late`. Por isso o
`chatguru-otimizador.user.js` (2.2, `@run-at document-start`) é diferente dos outros carregadores:

- roda **na hora** a cópia guardada no navegador, sem rede, e baixa a versão da `main` em segundo
  plano para a **próxima** abertura;
- então mudança em `codigo/chatguru-otimizador.js` vale no **segundo** F5 de cada PC (o primeiro
  baixa, o segundo roda), e não no primeiro;
- versão com erro de sintaxe não é guardada; versão que der erro ao rodar é descartada e marcada
  (`gl_codigo_chatguru-otimizador_ruim` no localStorage) e não volta até o código da `main` mudar;
- PC que nunca rodou baixa e roda tarde na primeira abertura, e cedo da segunda em diante.

Para conferir num PC, no console do ChatGuru: `__cgTurbo.stats.prodMode` tem de mostrar `on`.

Não copie este carregador para os outros scripts sem precisar: neles vale mais a mudança chegar no
primeiro F5.

### Dois scripts de atalhos no mesmo PC

Os quatro `codigo/BINDS-*.js` são o MESMO código: só muda a linha `EQUIPE` (há teste que confere —
mudou um, mude os quatro iguais). Instalados juntos num PC, ouviam as mesmas teclas, e uma tecla
só clicava em dois diálogos (F4 e F6–F9 existem em mais de uma equipe). Agora cada tecla dispara
em um só: os scripts se anotam em `window.__glBinds`, e vale o da primeira equipe desta ordem que
tiver a tecla — `fgts_operacional`, `clt_operacional`, `fgts`, `clt` — seja qual for a ordem de
carga. Tecla que só uma equipe tem segue funcionando, e um aviso vermelho pede ao TI para deixar
um script só. Equipe nova: acrescente em `PRIORIDADE` e `NOMES`, nos quatro arquivos.

## As regras vêm do servidor

A tecla do menu das mensagens, os campos que o script preenche sozinho, o prefixo das chaves de
dinheiro, a expressão do placeholder, os nomes das equipes e a ordem de prioridade entre elas
**não estão mais escritos aqui para valer**: vêm do tampermonkey-api (`app/regras.py` de lá), no
bloco `regras` das duas listas que os scripts já leem (`/mensagens-prontas` e `/binds-atalhos`).

- O que continua escrito nos scripts é só a **reserva**: vale na primeira abertura de um navegador,
  antes de a lista chegar, ou se o bloco vier faltando.
- Cada regra é conferida sozinha: a que vier torta não entra, e as outras valem.
- As regras ficam guardadas no navegador com a última lista boa: na abertura seguinte valem na hora
  (a tecla do menu, por exemplo), mesmo sem rede.
- Para mudar uma regra, mude lá. Mudar a reserva daqui só muda o que acontece sem o servidor.

O que segue aqui é o COMO: achar o nome do lead na página, clicar no botão do diálogo, montar o
nome da tecla a partir do evento do teclado.

## Testes

Sem dependência, na raiz do repositório: `node --test "testes/*.test.js"` (o carregador do
otimizador, os scripts de atalhos e o das mensagens prontas, numa página de mentira).

## ⚠ Quem escreve aqui roda código no ChatGuru de todos

Sem assinatura (decisão do dono em 25/09/2026, "desde que só essas 3 contas possam alterar"):
quem consegue escrever na `main` deste repositório roda código no ChatGuru de todos os
consultores, logado com a conta de cada um. Por isso:

- só os 3 **Owners** da GL-BUSINESS escrevem; o **Base role** da organização fica em **Read**;
- **deploy keys** seguem desligadas pela organização;
- dar escrita a mais alguém (pessoa, time, app ou chave) é dar isso junto;
- verificação em duas etapas ligada nas 3 contas.

## Para mudar um script

Edite `codigo/<NOME>.js` (não o `.user.js`) e suba na `main`. Antes, confira a sintaxe com
`node --check codigo/<NOME>.js`.

## Script novo

Crie `codigo/<NOME>.js` e copie um dos carregadores como `<NOME>.user.js`, trocando o `@name`,
o `@version`, as URLs e a constante `NOME`. O carregador só precisa ser instalado uma vez.
