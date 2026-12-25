# AI Debate Room

[English](README.md)

**Duas IAs debatem o seu caso. Um robô juiz confere se elas concordaram de verdade.**

![A sala de debate: um robô juiz com martelo no topo, a conversa logo abaixo e um personagem de cada lado](docs/images/hero.png)

Peça uma decisão a uma IA e ela costuma responder cedo demais. Junte duas e elas ficam educadas: concordam para agradar, e aquela preocupação incômoda de três mensagens atrás some sem ninguém notar.

O AI Debate Room é um aplicativo de Windows feito para dificultar isso. Você escreve um caso e escolhe duas IAs: Claude, GPT ou Gemini, em qualquer combinação, até a mesma dos dois lados. Elas debatem numa sala inspirada nos RPGs de console portátil antigos até aprovarem o mesmo texto. Aí o juiz lê a conversa inteira, procura atalhos e bate o martelo.

Serve para escolhas em que os dois lados têm argumento: um plano, uma arquitetura, dois jeitos de corrigir o mesmo bug.

## Veja em dois minutos

Você precisa de Windows e do [Node.js](https://nodejs.org) 24, ou 22.13 em diante na linha 22. Para a demonstração, não precisa de conta em nenhuma IA.

```
git clone https://github.com/joaolucasavm/ai-debate-room
cd ai-debate-room
npm install
npx electron . --demo=demo-pt
```

A demonstração roda um debate gravado e não gasta cota. O debate segue o idioma do caso. Essa gravação está em português, e `npm run demo` mostra outra em inglês. Os botões ficam sempre em inglês.

## Faça um debate real

1. Instale as ferramentas de linha de comando das IAs que quiser usar (Claude Code, Codex ou Antigravity) e entre na sua conta. O passo a passo está em [CONNECTIONS.md](docs/CONNECTIONS.md), em inglês. Também dá para usar chave de API.
2. Rode `npm start`.
3. Escolha o lado A, o lado B e o juiz, escreva o caso, adicione uma pasta ou arquivos se ajudar e clique em **Start debate**.

Um debate real envia mensagens de verdade, então gasta a cota da sua assinatura ou o crédito da sua API. O debate mais curto possível usa cinco mensagens.

Ainda não há download pronto. Para gerar um instalador comum de Windows, rode `npm run dist` e procure na pasta `dist/`. Ele não tem assinatura digital, então o Windows pode mostrar um aviso ao abrir.

## Como um debate acontece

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

Quem garante as regras é o código, não a boa vontade das IAs:

- **Abertura às cegas.** Nenhum lado vê a primeira resposta do outro antes de dar a sua.
- **Objeção não some.** Só quem levantou pode encerrar, e com motivo. Senão, o juiz decide.
- **Ou é a mesma versão, ou não tem acordo.** Cada proposta de resultado ganha um número, e os dois precisam aprovar o mesmo. Escrever "eu aprovo" no meio do texto não vale nada.
- **O juiz precisa de prova.** Para devolver um debate, ele tem que citar as palavras exatas. O app confere se alguém escreveu aquilo mesmo.
- **Quem manda é você.** Dá para intervir a qualquer momento. Sua mensagem vai para os dois lados e anula as aprovações anteriores.

Não há limite de rodadas. Se os lados travarem pela terceira vez, o app para e pede a sua decisão.

![O fim de um debate: o martelo bate, o carimbo DEBATE CLOSED aparece e a janela do veredito abre](docs/images/ending.gif)

O resultado abre na janela **The Verdict**, pronto para copiar ou salvar em Markdown. A conversa completa continua na tela, e **View raw** mostra o que cada IA escreveu e o que o app enviou a ela.

| Cream | Holo |
|---|---|
| ![A sala no tema Cream, com fundo claro e aconchegante](docs/images/room-cream.png) | ![A sala no tema Holo, com fundo quase preto](docs/images/room-holo.png) |

## Bom saber

- **As IAs só leem e pesquisam.** O app abre as três com a edição de arquivos bloqueada. Já o que elas conseguem *ler* varia: quando você adiciona fontes, o Codex pode ler fora da pasta escolhida. Veja [PRIVACY-AND-SECURITY.md](docs/PRIVACY-AND-SECURITY.md).
- **Seu caso e suas fontes vão para as empresas das IAs que você escolher.** O app não tem servidor próprio.
- **Gemini por assinatura tem um porém.** A equipe do Google já deu respostas contraditórias sobre usar esse login dentro de outros apps, e algumas falam em suspensão da conta. O app mostra um aviso antes. Com chave de API, essa dúvida não existe.
- **Testado** no Windows 11 com Claude Code 2.1.358, Codex CLI 0.180.0 e Antigravity CLI 1.6.4, com login de assinatura. O modo de chave de API tem testes automáticos com CLIs simulados, mas ainda não passou por um uso real.
- **Concordar não é estar certo.** Duas IAs e um juiz ainda podem errar juntos. Não há segunda instância.

## Documentação

Os detalhes estão em inglês:

- [How it works](docs/HOW-IT-WORKS.md): o motor, o juiz, o formato das mensagens, o código e como mudar as coisas
- [Connections](docs/CONNECTIONS.md): instalar, entrar na conta, testar e resolver cada erro
- [Privacy and security](docs/PRIVACY-AND-SECURITY.md): o que fica guardado, o que é enviado e o que "somente leitura" quer dizer na prática

## Marcas

Este projeto não tem vínculo com a Anthropic, a OpenAI ou o Google, nem é endossado por elas. Os nomes dos produtos aparecem só para identificar as ferramentas usadas. Os personagens são originais.

## Licença

[MIT](LICENSE). Feito por [João Lucas](https://github.com/joaolucasavm).
