# MesaJusta

O MesaJusta é uma plataforma colaborativa para dividir contas de bares e
restaurantes. O projeto contém landing page, demonstração local, salas em tempo
real e leitura assistida de comandas por imagem.

**[Abrir o app](https://mesajusta.com.br)** | **[Testar a demonstração](https://mesajusta.com.br/demo)**

Projeto pessoal de portfólio, em desenvolvimento.

## In English

MesaJusta is a web app for splitting restaurant and bar bills fairly: each person
selects what they consumed, and everyone sees the totals update in real time.

- **Real-time rooms:** guests join by link or QR Code, with no email or password.
- **AI-assisted receipt reading:** a photo becomes a structured draft that the host
  always reviews before creating the room.
- **Reliable money handling:** amounts are stored as integer cents, and atomic
  database functions protect concurrent selections.
- **Privacy:** receipt images are not stored by the app, and access is enforced with
  row-level security.

Stack: Next.js, React, TypeScript, Supabase (PostgreSQL, Auth, Realtime), OpenAI API,
Zod and Vitest. The documentation below is in Portuguese.

## Rotas

- `/`: landing page pública.
- `/demo`: demonstração offline com `localStorage`.
- `/criar-mesa`: fotografia assistida ou cadastro manual da conta.
- `/entrar`: entrada sem e-mail ou senha.
- `/mesa/[codigo]`: sala colaborativa em tempo real.
- `/api/ocr/receipt`: leitura autenticada de uma imagem.

Salas dinâmicas usam `noindex` e não entram no sitemap.

## Tecnologias

- Next.js 16, App Router e React 19
- TypeScript, Tailwind CSS 4, ESLint e Vitest
- Supabase PostgreSQL, Auth anônimo, RLS, RPC e Realtime
- OpenAI Responses API e Zod para saída estruturada
- `qrcode.react` para QR Code SVG
- npm

## Requisitos

- Node.js 22 ou superior
- npm 10 ou superior
- projeto Supabase para salas e rate limit
- projeto OpenAI opcional para OCR

## Executando localmente

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000). Sem Supabase, `/` e
`/demo` continuam funcionais. Sem configuração OpenAI, o cadastro manual e as
salas continuam funcionando e o OCR mostra indisponibilidade.

Variáveis públicas do Supabase:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://SEU_PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=SUA_CHAVE_PUBLICAVEL
```

Variável pública do CAPTCHA (opcional; sem ela, o login anônimo não pede
verificação):

```dotenv
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
```

A Secret Key do Turnstile é configurada somente no painel do Supabase. Siga a
[ordem de ativação](docs/supabase-setup.md#11-ativar-a-proteção-contra-robôs).

Variáveis server-side do OCR:

```dotenv
OPENAI_API_KEY=
OPENAI_OCR_MODEL=gpt-4o-mini
OPENAI_OCR_FALLBACK_MODEL=
OPENAI_SAFETY_SALT=
OCR_ENABLED=false
```

`OPENAI_API_KEY` e `OPENAI_SAFETY_SALT` são secretas. Nenhuma variável OpenAI
usa `NEXT_PUBLIC_`.

Guias:

- [Configuração do Supabase](docs/supabase-setup.md)
- [Configuração do OCR](docs/ocr-setup.md)

## Validação

```bash
npm run lint
npm run test
npm run build
npm start
```

## Fluxo colaborativo

1. O anfitrião cadastra ou importa e revisa até 50 itens.
2. `create_room_with_items` cria sala, anfitrião e itens em uma transação.
3. Link e QR Code permitem entrada por nome.
4. Cada navegador recebe sessão anônima própria.
5. RPCs atômicas protegem alocações concorrentes.
6. Realtime atualiza participantes, itens, status e totais.
7. O anfitrião bloqueia, reabre ou encerra uma conta reconciliada.

O código facilita ingresso, mas não autoriza acesso sozinho. A autorização usa
`auth.uid()`, participação ativa, RLS e RPCs.

## OCR assistido

Em `/criar-mesa`, o anfitrião pode fotografar ou selecionar uma imagem. O
navegador:

- corrige orientação quando suportada;
- preserva proporção e nunca amplia imagens pequenas;
- limita a 2000 × 3600;
- aplica fundo branco;
- converte para JPEG sem EXIF;
- reduz qualidade e dimensões até 3,5 MB;
- mantém a imagem somente em memória no MesaJusta durante a leitura.

A rota exige token Supabase válido, verifica assinatura binária e dimensões,
reserva uma tentativa idempotente e chama um provedor intercambiável. A
implementação inicial usa a Responses API com imagem em detalhe alto, saída Zod
estrita, `store: false`, sem streaming ou ferramentas.

O resultado passa por validação server-side e alimenta o mesmo
`DraftRoomItem`, editor, validação financeira e RPC do cadastro manual. O OCR
nunca cria a sala automaticamente.

### Reconciliação

A revisão mostra total, subtotal, taxa, desconto, soma e diferença. Valores
permanecem em centavos inteiros. Se houver divergência, o usuário precisa
confirmar que revisou os valores.

Taxa de serviço positiva vira sugestão compartilhada. Desconto aparece como
informação e nunca vira item negativo.

### Rate limit e privacidade

`ocr_attempts` registra somente metadados operacionais. Limites iniciais:

- 5 tentativas por hora;
- 20 tentativas em 24 horas;
- 50 tentativas em 24 horas somando todos os usuários.

Ao atingir o limite global, a rota responde 429 sem chamar a OpenAI e sugere o
cadastro manual.

Imagem, Base64, texto extraído, produtos, preços, total, token e IP não são
armazenados. O fallback avançado é opcional, explícito e conta como nova
tentativa.

## Estrutura principal

```text
src/
├── app/
│   ├── api/ocr/receipt/route.ts
│   ├── criar-mesa/page.tsx
│   ├── demo/page.tsx
│   ├── entrar/page.tsx
│   └── mesa/[codigo]/
├── features/
│   ├── bill-demo/
│   ├── receipt-ocr/
│   │   ├── components/
│   │   ├── image-preprocessing.ts
│   │   ├── image-validation.ts
│   │   ├── receipt-draft-mapper.ts
│   │   └── receipt-ocr-route.ts
│   └── rooms/
└── lib/
    ├── ai/
    ├── billing/
    └── supabase/
supabase/
└── migrations/
docs/
├── ocr-setup.md
└── supabase-setup.md
```

## Segurança

- valores monetários sempre em centavos inteiros;
- chave OpenAI somente no servidor;
- autenticação anônima validada novamente na rota;
- identificador de segurança pseudonimizado com SHA-256;
- CAPTCHA Cloudflare Turnstile opcional para criar sessões anônimas;
- RLS habilitado;
- escritas diretas em `ocr_attempts` revogadas;
- texto da imagem tratado como entrada não confiável;
- sem tool calls, navegação, HTML retornado ou execução de código;
- nenhum token, imagem ou Base64 em logs.

## Funcionalidades implementadas

- landing page, SEO e redes sociais
- demonstração financeira offline
- salas, QR Code e colaboração Realtime
- alocações unitárias e compartilhadas
- reconciliação e controles do anfitrião
- captura/seleção de imagem com consentimento
- OCR autenticado e saída estruturada
- revisão no editor manual existente
- reservas idempotentes e rate limit
- fallback avançado explícito
- testes com fixtures sintéticas e mocks

## Limitações

- OCR depende de configuração e sempre exige revisão
- sem armazenamento ou histórico de comandas
- sem PDF ou múltiplas imagens
- sem garantia para comandas manuscritas
- sem recorte e correção geométrica avançada
- sem pagamentos, Pix ou cartão
- sem login permanente, painel de restaurante ou integração POS
- sem analytics ou observabilidade externa
- o limite global de OCR é compartilhado: abuso pode esgotar as leituras do dia,
  mas o cadastro manual continua disponível

## Próximas etapas

1. Avaliação de qualidade do OCR
2. Histórico temporário
3. Proteção antiabuso
4. Observabilidade
5. Pagamentos
6. Integração com restaurantes

## Uso do código

O código está disponível para consulta e avaliação. Este repositório ainda não tem uma
licença de código aberto; para reutilizar o código, entre em contato.
