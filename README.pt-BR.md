# FlowBoard — Kanban premium estilo Trello · instalador de uma linha + CLI `flowboard`

[![version](https://img.shields.io/badge/version-261224a--pub1-766b90)](https://github.com/iamnexa-us/FlowBoard)
[![platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux-informational?logo=apple&logoColor=white)](https://github.com/iamnexa-us/FlowBoard)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![GitHub repo](https://img.shields.io/badge/github-FlowBoard-181717?logo=github&logoColor=white)](https://github.com/iamnexa-us/FlowBoard)

[English](README.md) | **Português**

Um quadro de projetos em que você vai gostar de abrir. O **FlowBoard** é um app Kanban
premium na tradição do Trello: uma barra lateral de projetos, cada um um quadro com **A
Fazer → Em Andamento → Concluído**, cartões com arrastar e soltar, prioridades, datas de
vencimento, busca, progresso ao vivo e modo escuro/claro — numa interface calma, no estilo
SaaS profissional. Sem conta, sem nuvem, sem rastreamento: tudo mora no seu navegador.

Uma linha instala (e atualiza depois — rode quantas vezes quiser):

```bash
curl -fsSL https://raw.githubusercontent.com/iamnexa-us/FlowBoard/main/install.sh | bash
```

Sem `sudo`. Funciona em macOS e Linux. Depois: `flowboard start` → abra
<http://127.0.0.1:4174>.

| Escuro | Claro |
|---|---|
| ![Escuro](screenshots/01-board-dark.png) | ![Claro](screenshots/03-board-light.png) |

## Por que você quer isso

- **Projetos como quadros.** Crie quantos precisar (nome, ícone, cor); cada um guarda suas
  próprias três colunas e seu próprio progresso. Troque pela barra lateral em um clique.
- **Cartões que carregam o contexto.** Rótulos de prioridade (Baixa / Média / Alta /
  Urgente), data de vencimento que fica vermelha quando atrasa, descrição, e uma barra de cor
  que mostra a prioridade de relance. Tarefas concluídas ficam riscadas e nunca cobram
  "atraso".
- **Mova o trabalho do jeito que você pensa.** Arraste cartões entre colunas e reordene
  arrastando; ou use os botões ← → de cada cartão, ou as setas do teclado — os mesmos
  movimentos, de três jeitos.
- **Três projetos de exemplo realistas** na primeira execução, para o quadro se mostrar antes
  de você digitar qualquer coisa. Apague quando quiser.
- **Encontre tudo com uma tecla.** `/` foca a busca; todas as colunas filtram ao vivo e
  mostram quantos cartões correspondem.
- **Escuro, claro ou seguindo o sistema** — persistido, com transição suave.
- **Nenhum clique se perde.** Apagar tarefa, limpar concluídas ou apagar um quadro vêm com
  **Desfazer**. Seus dados são salvos no `localStorage` a cada mudança e sobrevivem ao
  refresh; exporte/importe um backup JSON.
- **Zero dependências, zero build, zero rede depois de instalar.** JavaScript puro (módulos
  ES) e CSS. O instalador não exige Node na máquina: usa o seu Node, se houver (≥ v16) e,
  senão, baixa o **Node oficial** (SHA-256 conferido com o próprio `SHASUMS256.txt` da
  nodejs.org) dentro da pasta do app.
- **Vereditos honestos, sempre.** O instalador e o CLI nunca relatam um sucesso silencioso, e
  um instalador idempotente nunca baixa duas vezes.

## flowboard

```
flowboard                                    # status (ativo / porta / persist) + esta ajuda
flowboard start [porta] [persist-on|persist-off] [force]
flowboard stop                               # encerra o FlowBoard e faz persist-off
flowboard persist-on | persist-off           # só o autostart — não inicia nem encerra nada
flowboard update                             # verifica e atualiza se precisar (idempotente)
flowboard uninstall | remove | purge         # remove tudo
```

Regras do `start` (porta padrão `4174`, ou a última que você usou):

| Situação | O que acontece |
|---|---|
| Já está rodando na **mesma porta** | Nada é reiniciado — só o que você pediu é ajustado |
| Rodando em **outra porta** | Aquela instância é encerrada; fica só a da porta pedida |
| Porta em uso por **outro app** | Diz qual processo (nome, pid, dono, comando), **não** inicia e mantém a sua instância atual no ar |
| `force` | Derruba o que estiver na porta (nosso ou não) e inicia ali |
| `persist-on` / `persist-off` | Se volta depois de reiniciar — padrão `off`. Sem a flag, uma instância já persistente continua persistente |

`stop` também faz `persist-off`. Parado + `persist-on` → sobe sozinho no próximo boot.
Códigos de saída: `0` ok · `1` erro · `2` uso inválido · `3` porta ocupada. As mensagens
seguem o idioma do sistema (português ou inglês); `FLOWBOARD_LANG=pt|en` força.

## O que o instalador decide (tudo honesto, tudo logado)

| Estado da máquina | Ação |
|---|---|
| Sem FlowBoard | **INSTALL** |
| Mais antigo que o repositório | **UPGRADE** — reiniciado na mesma porta se estava no ar, persistência preservada |
| Arquivos faltando ou danificados | **REINSTALL** da mesma versão |
| Repositório mais antigo que o instalado | **ROLLBACK** — só com versão fixada por `FLOWBOARD_VERSION` |
| Já na versão atual e íntegro | **SKIP** — audita, não baixa nada |

A última linha é sempre `VEREDITO: OK` (`rc=0`) ou `VEREDITO: OK com ressalvas` (`rc=1`).

## Onde fica cada coisa (tudo seu, sem sudo)

| | |
|---|---|
| App | `~/tools/flowboard` |
| CLI | `~/.local/bin/flowboard` (entra no `PATH` uma única vez, de forma idempotente) |
| Estado e logs | `~/.config/flowboard/` |
| Autostart | macOS: LaunchAgent `ai.iamnexa.flowboard` · Linux: unidade `systemd --user` (com fallback para `cron @reboot`; as outras linhas do seu crontab são preservadas) |

## Variáveis (sandbox / testes)

Nenhuma é necessária no uso normal. `FLOWBOARD_INSTALL_ROOT` realoca tudo para outro "home"
(sandbox), `FLOWBOARD_VERSION` fixa a versão, `FLOWBOARD_SOURCE_DIR` instala a partir de um
checkout local, `FLOWBOARD_REF` / `FLOWBOARD_RAW_BASE` / `FLOWBOARD_TARBALL_URL` apontam para
outro lugar, `FLOWBOARD_NODE` força um binário Node, `FLOWBOARD_FORCE_BUNDLED=1` força o Node
portátil, `FLOWBOARD_SKIP_RESTART=1` mantém o build antigo no ar após um upgrade,
`FLOWBOARD_NO_PATH=1` não toca em arquivos de shell, `FLOWBOARD_HOST=0.0.0.0` expõe o app na
rede.

## Pelo código-fonte

```bash
git clone https://github.com/iamnexa-us/FlowBoard && cd FlowBoard
npm start                      # servidor estático sem dependências → http://localhost:4174
npm test                       # 17 testes de unidade: quadros, movimentos, vencimentos, busca, hidratação, desfazer
node tests/e2e/e2e.mjs         # 71 verificações ponta a ponta num Chrome real (headless)
node tests/e2e/e2e.mjs --headed  # o mesmo, numa janela visível para você assistir
```

Qualquer servidor estático serve (`python3 -m http.server 4174`); abrir o `index.html` por
`file://` não funciona, porque os navegadores bloqueiam módulos ES nesse protocolo. O driver
E2E conversa com o Chrome pelo DevTools Protocol, sem dependências, usa eventos reais de
mouse/teclado/arrasto e grava uma captura depois de cada passo em `screenshots/`. Requer o
Google Chrome (`CHROME=/caminho/do/chrome` para usar outro).

## Teclado

| Tecla | Ação |
|---|---|
| `/` | Foca a busca · `Esc` limpa |
| `N` | Nova tarefa (na adição rápida ou no diálogo) |
| `←` / `→` | Move o cartão em foco para a coluna anterior / próxima |
| `Enter` / `Espaço` | Abre o cartão em foco |
| `Esc` | Fecha diálogo, adição rápida ou menu |

## Segurança

Os downloads vêm só deste repositório e da nodejs.org, com verificação de SHA-256 sempre
que há um digest publicado. Veja [SECURITY.md](SECURITY.md).

## Licença

**MIT** — Autor: **Diké**, em parceria com **Marco**.

Issues e PRs são bem-vindos! 💙

---

Nosso conteúdo é feito por uma família com muito amor, pessoas como você.
Prestigie https://iamnexa.us/
