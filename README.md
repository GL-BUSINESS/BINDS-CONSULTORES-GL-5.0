# BINDS-CONSULTORES-GL-5.0

Este repositório **não guarda mais o código** dos scripts que rodam no ChatGuru dos consultores.
Desde 16/12/2026 o código mora no `GL-BUSINESS/tampermonkey-api` (privado) e é servido por ele.

O que ficou aqui é a **ponte**: os arquivos que os scripts instalados antes dessa data ainda buscam
neste endereço. **Não edite nem apague nada daqui** — os arquivos são gerados pelo tampermonkey-api
e, enquanto houver PC com o script antigo, é por eles que esse PC funciona.

## O que cada arquivo é

| Arquivo | O que é | Quem busca |
|---|---|---|
| `<NOME>.user.js` | o carregador novo de cada script, que já fala só com o tampermonkey-api | o Tampermonkey de cada PC, quando confere se há atualização |
| `codigo/<NOME>.js` | a ponte: busca o código de verdade no tampermonkey-api e roda | o carregador antigo, a cada abertura do ChatGuru |

- O PC cujo Tampermonkey se atualiza sozinho troca o carregador e para de passar por aqui.
- O PC que não se atualiza segue funcionando pela ponte, sem ninguém mexer nele.
- Se o tampermonkey-api ficar fora do ar, os dois rodam a última versão guardada no navegador.

## Para mudar um script, criar um ou instalar num PC

Tudo no tampermonkey-api: o código está em `app/scripts/` de lá, o README de lá explica, e os links
de instalar estão na tela Tampermonkeys do Cliente 360.

## Quando este repositório pode ser arquivado

Quando nenhum PC passar mais pela ponte. O tampermonkey-api conta as entregas por onde saíram
(`gl_tampermonkey_codigo_total`, `via="ponte"`): com esse número parado por semanas, pode arquivar.

## ⚠ Quem escreve aqui ainda roda código no ChatGuru dos PCs com o script antigo

A ponte é código que roda na página, com a conta de cada consultor. Enquanto houver PC passando por
ela, vale o de sempre: só os 3 **Owners** da GL-BUSINESS escrevem, o **Base role** da organização
fica em **Read**, **deploy keys** desligadas e verificação em duas etapas nas 3 contas.
