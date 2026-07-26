# MesaJusta

O MesaJusta é uma plataforma colaborativa para dividir contas de bares e
restaurantes de forma simples e justa. O projeto contém a landing page pública,
uma demonstração totalmente local e a fundação do MVP com salas em tempo real.

O produto e este repositório são privados e permanecem em desenvolvimento.

## Rotas

- `/`: landing page pública e responsiva.
- `/demo`: demonstração offline em um único dispositivo, com `localStorage`.
- `/criar-mesa`: cadastro manual da conta e criação da sala.
- `/entrar`: entrada sem e-mail ou senha por código e nome.
- `/mesa/[codigo]`: sala colaborativa, QR Code, alocações e totais em tempo
  real.

As páginas dinâmicas de sala usam `noindex` e não entram no sitemap.

## Tecnologias

- Next.js 16 com App Router e React 19
- TypeScript e Tailwind CSS 4
- ESLint e Vitest
- Supabase PostgreSQL, Auth anônimo, RLS, RPC e Realtime
- `qrcode.react` para QR Code SVG local
- npm

## Requisitos

- Node.js 22 ou superior
- npm 10 ou superior
- projeto Supabase para usar as salas colaborativas

## Executando localmente

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000). Sem variáveis do
Supabase, `/` e `/demo` continuam funcionais; as rotas colaborativas mostram uma
tela amigável de configuração necessária.

Para habilitar salas, copie `.env.example` para `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://SEU_PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=SUA_CHAVE_PUBLICAVEL
```

Não use secret key ou `service_role` no navegador. O guia completo está em
[docs/supabase-setup.md](docs/supabase-setup.md).

## Validação e produção

```bash
npm run lint
npm run test
npm run build
npm start
```

## Fluxo colaborativo

1. O anfitrião informa seu nome e cadastra até 50 itens manualmente.
2. A RPC `create_room_with_items` cria sala, anfitrião e itens na mesma
   transação, calcula o total e retorna um código não ambíguo de oito
   caracteres.
3. O link e o QR Code levam convidados a `/entrar?codigo=CODIGO`.
4. Cada navegador obtém uma sessão anônima oficial do Supabase.
5. `join_room` vincula o nome àquela sala, com limite de oito participantes.
6. Cada pessoa altera somente suas alocações; funções PostgreSQL atômicas
   protegem quantidades concorrentes.
7. eventos Realtime atualizam participantes, itens, status e alocações.
8. O anfitrião bloqueia a divisão quando o valor está reconciliado e pode então
   reabrir ou encerrar definitivamente.

O código facilita o ingresso, mas não autoriza acesso sozinho. A autorização
depende de `auth.uid()`, participação ativa, RLS e validações nas RPCs.

## Estrutura principal

```text
src/
├── app/
│   ├── criar-mesa/page.tsx
│   ├── demo/page.tsx
│   ├── entrar/page.tsx
│   ├── mesa/[codigo]/
│   └── page.tsx
├── components/                    # Landing page
├── features/
│   ├── bill-demo/                 # Demonstração local preservada
│   └── rooms/
│       ├── components/            # Editor, entrada e sala ao vivo
│       ├── room-api.ts            # Auth, queries e chamadas RPC
│       ├── room-realtime.ts       # Assinatura e ciclo de conexão
│       ├── room-selectors.ts      # Projeção para o modelo financeiro
│       ├── room-types.ts
│       └── room-validation.ts
└── lib/
    ├── billing/                   # Cálculos em centavos reutilizados
    ├── supabase/                  # Configuração e cliente browser
    └── room-code.ts
supabase/
└── migrations/                    # Banco, RLS, RPC e Realtime
docs/
└── supabase-setup.md
```

## Modelo financeiro

Todos os valores são armazenados e calculados em centavos inteiros. Entradas
como `12`, `12,5`, `12,50` e `R$ 12,50` passam por um parser determinístico.
Não se usa `parseFloat` nos cálculos finais.

Itens por unidade multiplicam quantidade por preço unitário. Nos itens
compartilhados, a divisão usa quociente inteiro e entrega os centavos restantes
na ordem estável de `joined_at` e, em empate, `id`. Assim, R$ 32,00 entre três
pessoas resulta em R$ 10,67, R$ 10,67 e R$ 10,66. Valores individuais são
derivados das alocações, nunca gravados de forma redundante.

## Banco e segurança

A migration cria `rooms`, `room_participants`, `bill_items` e
`item_allocations`, com UUIDs, limites, integridade referencial e expiração em
24 horas. RLS está habilitado em todas as tabelas.

Escritas diretas pelo cliente são revogadas. As operações passam pelas funções
`create_room_with_items`, `join_room`, `set_my_unit_allocation`,
`set_my_shared_selection`, `remove_room_participant` e `set_room_status`.
Funções críticas bloqueiam linhas durante a transação para impedir
superalocação.

## Realtime

A sala carrega um snapshot autorizado por RLS e mantém uma única assinatura
filtrada por `room_id` para as tabelas relevantes. A interface informa
conectando, conectado, reconectando, degradado ou erro. Em falha, os dados
permanecem visíveis e podem ser recarregados manualmente; a interface não
simula uma sincronização que não ocorreu.

## Demonstração local

`/demo` continua independente do backend e salva o estado na chave versionada
`mesajusta:demo:v1`. Ela é útil para validar a matemática offline, mas não cria
salas, não sincroniza dispositivos e não representa pagamentos reais.

## Funcionalidades implementadas

- Landing page, SEO, Open Graph, favicon, robots e sitemap
- Demonstração local com unidades, compartilhados e reconciliação
- Editor manual de comanda e total em centavos
- Salas com código curto, link e QR Code
- Entrada por nome com autenticação anônima
- RLS, RPCs transacionais e limites de abuso básicos
- Alocação própria de itens em tempo real
- Resumos de todos os participantes e controles do anfitrião
- Estados de conexão, mesa aberta, bloqueada, encerrada e expirada
- Testes unitários da matemática, parser, validações, códigos e snapshots

## Limitações atuais

- Sem OCR, upload de imagem ou câmera
- Sem pagamentos, Pix ou cartão
- Sem login permanente, recuperação de conta ou histórico de usuário
- Sem chat, notificações, painel de restaurante ou integração com POS
- Sem analytics, observabilidade ou aplicativo nativo
- A configuração Supabase e as migrations precisam ser aplicadas pelo
  responsável do projeto
- CAPTCHA, rate limiting e monitoramento devem ser avaliados antes de uma
  abertura pública em grande escala

## Próximas etapas

1. OCR
2. Revisão da comanda extraída
3. Histórico temporário
4. Pagamentos
5. Integração com restaurantes
6. Proteção antiabuso
7. Observabilidade

> **Projeto privado:** o produto está em desenvolvimento e o escopo, a
> identidade e a experiência ainda podem evoluir.
