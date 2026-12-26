<div align="center">

# AI Debate Room

**Duas IAs debatem o seu caso. Um robô juiz confere se elas concordaram de verdade.**

[![License: MIT](https://img.shields.io/badge/license-MIT-4a4668)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows-4a4668)
![Electron 45](https://img.shields.io/badge/Electron-45-4a4668?logo=electron&logoColor=white)
![Plain JavaScript](https://img.shields.io/badge/JavaScript-no%20framework-4a4668?logo=javascript&logoColor=white)
[![AI-assisted](https://img.shields.io/badge/AI--assisted-yes-d9a441)](#feito-com-ajuda-de-ia)

[English](README.md) | Português

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img src="docs/images/hero.png" alt="A sala de debate: um robô juiz com martelo no topo, a conversa logo abaixo e um robô de cada lado" width="900">
</picture>

</div>

## Sobre

Peça uma decisão a uma IA e ela costuma responder cedo demais. Junte duas e elas ficam educadas: concordam para agradar, e aquela preocupação incômoda de três mensagens atrás some sem ninguém notar.

O AI Debate Room é um aplicativo de Windows feito para dificultar isso. Você escreve um caso e escolhe duas IAs: Claude, GPT ou Gemini, em qualquer combinação, até a mesma dos dois lados. Elas debatem numa sala inspirada nos RPGs de console portátil antigos até aprovarem o mesmo texto. Aí o juiz lê a conversa inteira, procura atalhos e bate o martelo.

Serve para escolhas em que os dois lados têm argumento: um plano, uma arquitetura, dois jeitos de corrigir o mesmo bug.

<div align="center">
  <img src="docs/images/ending.gif" alt="O fim de um debate: o martelo bate, o carimbo DEBATE CLOSED aparece e a janela do veredito abre" width="800">
</div>

## Índice

- [Recursos](#recursos)
- [Como começar](#como-começar)
- [Uso](#uso)
- [Como funciona](#como-funciona)
- [Bom saber](#bom-saber)
- [Documentação](#documentação)
- [Contribuir](#contribuir)
- [Feito com ajuda de IA](#feito-com-ajuda-de-ia)
- [Licença](#licença)

## Recursos

Quem garante as regras é o código, não a boa vontade das IAs:

- **Abertura às cegas.** Nenhum lado vê a primeira resposta do outro antes de dar a sua.
- **Objeção não some.** Só quem levantou pode encerrar, e com motivo. Senão, o juiz decide.
- **Ou é a mesma versão, ou não tem acordo.** Cada proposta de resultado ganha um número, e os dois precisam aprovar o mesmo. Escrever "eu aprovo" no meio do texto não vale nada.
- **Um juiz que precisa de prova.** Para devolver um debate, ele tem que citar as palavras exatas. O app confere se alguém escreveu aquilo mesmo.
- **Quem manda é você.** Dá para intervir a qualquer momento. Sua mensagem vai para os dois lados e anula as aprovações anteriores.
- **Nada escondido.** A conversa completa continua na tela, e **View raw** mostra o que cada IA escreveu e o que o app enviou a ela.
- **Suas próprias contas.** O app usa as ferramentas oficiais de linha de comando, com o login da sua assinatura ou uma chave de API. Ele não tem servidor.

<div align="center">
  <img src="docs/images/objection.png" alt="Uma caixa de fala com o selo OBJECTION! e o cartão que mostra a objeção aberta" width="640">
</div>

<br>

| Cream | Holo |
|---|---|
| ![A sala no tema Cream, com fundo claro e aconchegante](docs/images/room-cream.png) | ![A sala no tema Holo, com fundo quase preto](docs/images/room-holo.png) |

## Como começar

### Requisitos

- Windows 11
- [Node.js](https://nodejs.org) 24, ou 22.13 em diante na linha 22
- [Git](https://git-scm.com)

### Veja a demonstração

Não precisa de conta em nenhuma IA. Ela roda um debate gravado e não gasta cota.

```
git clone https://github.com/joaolucasavm/ai-debate-room
cd ai-debate-room
npm install
npx electron . --demo=demo-pt
```

Essa gravação está em português, e `npm run demo` mostra outra em inglês.

## Uso

1. Instale as ferramentas de linha de comando das IAs que quiser usar (Claude Code, Codex ou Antigravity) e entre na sua conta. O passo a passo está em [Connections](docs/CONNECTIONS.md), em inglês.
2. Rode `npm start`.
3. Escolha o lado A, o lado B e o juiz, escreva o caso, adicione uma pasta ou arquivos se ajudar e clique em **Start debate**.

![A tela inicial: lado A, juiz e lado B, cada um com AI, Model e Effort, acima da caixa do caso](docs/images/home.png)

Um debate real envia mensagens de verdade, então gasta a cota da sua assinatura ou o crédito da sua API. O debate mais curto possível usa cinco mensagens. O debate segue o idioma do caso, e os botões ficam sempre em inglês.

O resultado abre na janela **The Verdict**, pronto para copiar ou salvar em Markdown. Se você pedir arquivos, como uma página, um CSV, um script ou um PDF, o app cria todos depois da aprovação e mostra a pasta, com botões para abrir ou salvar em outro lugar. Word, Excel e imagens não são suportados.

Para gerar um instalador comum de Windows para você, rode `npm run dist` e procure na pasta `dist/`. Ele não tem assinatura digital, então o Windows pode mostrar um aviso ao abrir.

## Como funciona

```mermaid
flowchart TD
    A["Abertura<br/>os dois respondem às cegas"] --> B["Debate<br/>uma mensagem por vez"]
    B -->|"os dois aprovam a mesma versão"| C["Revisão<br/>o juiz lê tudo"]
    B -->|"3 mensagens sem mudança"| D["Desempate<br/>o juiz decide"]
    D --> B
    C -->|"alguém fugiu do assunto"| B
    C -->|"acordo honesto"| E["Veredito"]
    C -->|"devolvido pela segunda vez"| F["Veredito com ressalvas"]
```

Não há limite de rodadas. Se os lados travarem pela terceira vez, o app para e pede a sua decisão.

```
src/engine/       as regras do debate, sem tela, rede ou CLI
src/providers/    um adaptador por IA, mais um gravado para a demonstração
src/app/          processo principal do Electron, sessões, chaves cifradas
src/ui/           início, sala, encerramento, configurações e temas
tests/            motor, adaptadores, sessões e a janela de verdade
```

| Feito com | Para |
|---|---|
| Electron e JavaScript puro | O app, sem framework de interface |
| marked e DOMPurify | Mostrar o texto das IAs com segurança |
| Testes do Node e Playwright | Testes com IAs gravadas, sem gastar cota |

## Bom saber

- **As IAs só leem e pesquisam.** O app abre as três com a edição de arquivos bloqueada. Quem cria os arquivos do resultado é o app, na pasta da própria sessão. Já o que elas conseguem *ler* varia: quando você adiciona fontes, o Codex pode ler fora da pasta escolhida. Veja [Privacy and security](docs/PRIVACY-AND-SECURITY.md).
- **Seu caso e suas fontes vão para as empresas das IAs que você escolher.**
- **Gemini por assinatura tem um porém.** A equipe do Google já deu respostas contraditórias sobre usar esse login dentro de outros apps, e algumas falam em suspensão da conta. O app mostra um aviso antes. Com chave de API, essa dúvida não existe.
- **Testado** no Windows 11 com Claude Code 2.1.358, Codex CLI 0.180.0 e Antigravity CLI 1.6.4, com login de assinatura. O modo de chave de API tem testes automáticos com CLIs simulados, mas ainda não passou por um uso real.
- **Concordar não é estar certo.** Duas IAs e um juiz ainda podem errar juntos. Não há segunda instância.

## Documentação

Os detalhes estão em inglês:

- [How it works](docs/HOW-IT-WORKS.md): o motor, o juiz, o formato das mensagens, o código e como mudar as coisas
- [Connections](docs/CONNECTIONS.md): instalar, entrar na conta, testar e resolver cada erro
- [Privacy and security](docs/PRIVACY-AND-SECURITY.md): o que fica guardado, o que é enviado e o que "somente leitura" quer dizer na prática
- [Changelog](CHANGELOG.md): o que mudou em cada versão

## Contribuir

Ideias e relatos de erro são bem-vindos. Leia antes o [CONTRIBUTING.md](CONTRIBUTING.md). Para problemas de segurança, siga o [SECURITY.md](SECURITY.md) em vez de abrir uma issue pública.

## Feito com ajuda de IA

Não fiz este projeto sozinho. A ideia, as regras do debate, o desenho da sala e as decisões de produto são minhas. O código, os testes e a documentação foram escritos com IA, principalmente o Claude Code, sob a minha direção. Agentes de IA também revisaram a segurança do projeto, e os problemas que eles acharam foram corrigidos antes da publicação.

## Licença

[MIT](LICENSE). Feito por [João Lucas](https://github.com/joaolucasavm).

Este projeto não tem vínculo com a Anthropic, a OpenAI ou o Google, nem é endossado por elas. Os nomes dos produtos aparecem só para identificar as ferramentas usadas. Os personagens são originais.
