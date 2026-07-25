# MesaJusta

Plataforma colaborativa para dividir contas de bares e restaurantes de forma
justa e simples.

## Sobre o projeto

O repositório contém a landing page pública do MesaJusta e uma demonstração
interativa da lógica de divisão de contas. A demonstração valida o modelo de
dados, as alocações por unidade, os itens compartilhados e a reconciliação do
total antes da implementação do MVP colaborativo.

O produto e este repositório são privados e permanecem em desenvolvimento.

## Rotas

- `/`: landing page pública e responsiva.
- `/demo`: demonstração interativa executada inteiramente no navegador.

### Limitações da demonstração

A rota `/demo` simula todos os participantes em um único dispositivo. Ela não
cria salas reais, não sincroniza celulares e não possui QR Code, autenticação,
API ou banco de dados. Os exemplos não representam pagamentos reais.

## Tecnologias

- Next.js 16 com App Router
- React 19
- TypeScript
- Tailwind CSS 4
- ESLint
- Vitest
- npm

## Requisitos

- Node.js 20.9 ou superior
- npm 10 ou superior

## Executando localmente

```bash
npm install
npm run dev
```

Acesse:

- [http://localhost:3000](http://localhost:3000)
- [http://localhost:3000/demo](http://localhost:3000/demo)

## Validação e produção

```bash
npm run lint
npm run test
npm run build
npm start
```

## Estrutura principal

```text
src/
├── app/
│   ├── demo/page.tsx              # Rota da demonstração
│   ├── globals.css                # Identidade visual e responsividade
│   ├── layout.tsx                 # Layout e metadados
│   ├── page.tsx                   # Landing page
│   ├── robots.ts
│   └── sitemap.ts
├── components/                    # Componentes da landing page
├── config/site.ts                 # Configuração e redes sociais
├── features/bill-demo/
│   ├── components/                # Interface da demonstração
│   ├── demo-data.ts               # Conta e estado iniciais
│   ├── demo-reducer.ts            # Transições de estado
│   ├── storage.ts                 # Validação da persistência local
│   └── types.ts                   # Modelo de dados
└── lib/billing/
    ├── allocations.ts             # Cálculos financeiros puros
    ├── allocations.test.ts        # Testes da matemática
    └── currency.ts                # Formatação monetária
```

## Modelo financeiro

Todos os valores são armazenados e calculados em centavos inteiros. Por
exemplo, `R$ 34,00` é representado como `3400`. Números de ponto flutuante não
são usados nos cálculos monetários.

Itens por unidade são multiplicados pelo preço unitário em centavos. Itens
compartilhados usam divisão inteira: o quociente é atribuído a todos e os
centavos restantes são distribuídos, um por pessoa, na ordem estável em que os
participantes foram selecionados. Assim, R$ 32,00 entre três pessoas resulta em
R$ 10,67, R$ 10,67 e R$ 10,66.

## Persistência local

O estado da demonstração é salvo no `localStorage` com a chave versionada
`mesajusta:demo:v1`. O acesso ocorre somente no navegador, após a montagem do
componente. Dados inválidos são ignorados e substituídos pelo estado inicial. O
botão de reinicialização apaga somente essa chave, após confirmação.

Nenhuma informação sensível, cookie ou dado de servidor é utilizado.

## Funcionalidades implementadas

- Landing page institucional, SEO, Open Graph, favicon, robots e sitemap
- Links oficiais para Instagram, TikTok e YouTube
- Seleção, adição e remoção de até oito participantes
- Alocação e devolução de itens por unidade
- Divisão igual de item compartilhado com reconciliação de centavos
- Resumos individuais e total de cada participante
- Progresso, pendências e confirmação de conta concluída
- Restauração e reinicialização do estado local
- Interface responsiva e acessível para toque e teclado
- Testes unitários da lógica financeira

## Ainda não implementado

- OCR, upload ou câmera
- Criação real de salas e entrada por nome
- QR Code
- Colaboração e sincronização em tempo real
- Banco de dados, APIs ou autenticação
- Pagamentos, Pix ou integração com restaurantes
- Analytics, inteligência artificial ou aplicativo nativo

## Próximos marcos sugeridos

1. Criação real de salas
2. Entrada por nome
3. QR Code
4. Sincronização em tempo real
5. OCR e revisão da comanda

> **Projeto privado:** o produto está em desenvolvimento e o escopo, a
> identidade e a experiência ainda podem evoluir.
