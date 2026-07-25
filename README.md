# MesaJusta

Plataforma colaborativa para dividir contas de bares e restaurantes de forma
justa e simples.

## Sobre esta versão

Esta é a primeira versão pública do site institucional do MesaJusta. Seu
objetivo é apresentar a ideia do produto em uma landing page responsiva,
estabelecer a identidade inicial da marca e preparar a base técnica para uma
publicação futura na Vercel.

Esta entrega é apenas informativa: os exemplos de conta e participantes são
demonstrações visuais, sem processamento ou interação real.

## Tecnologias

- Next.js 16 com App Router
- React 19
- TypeScript
- Tailwind CSS 4
- ESLint
- npm

## Requisitos

- Node.js 20.9 ou superior
- npm 10 ou superior

## Executando localmente

Instale as dependências:

```bash
npm install
```

Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000) no navegador.

## Validação e produção

Execute a análise do código:

```bash
npm run lint
```

Gere a versão de produção:

```bash
npm run build
```

Inicie localmente a versão gerada:

```bash
npm start
```

## Estrutura principal

```text
src/
├── app/
│   ├── globals.css       # Estilos globais e responsivos
│   ├── layout.tsx        # Layout, idioma e metadados
│   ├── page.tsx          # Composição da landing page
│   ├── robots.ts         # Regras para mecanismos de busca
│   └── sitemap.ts        # Mapa público do site
├── components/           # Seções e componentes visuais
└── config/
    └── site.ts           # Dados gerais e links sociais
```

## Escopo atual

- Landing page institucional de uma página
- Layout responsivo para celular, tablet e desktop
- Demonstração visual não funcional da proposta
- Navegação interna e acessível
- SEO básico, Open Graph, favicon, `robots.txt` e `sitemap.xml`
- Configuração pronta para build e futura publicação na Vercel

## Fora do escopo desta versão

Esta versão **não** inclui:

- OCR ou leitura de comandas
- Criação de salas ou QR Code funcional
- Divisão de contas
- Autenticação ou cadastro
- Banco de dados ou APIs
- Pagamentos
- Analytics
- Newsletter ou formulário de interesse

## Próximos passos

- Validar a comunicação e a identidade visual com usuários
- Configurar os endereços oficiais das redes sociais
- Publicar a landing page na Vercel
- Planejar e implementar o MVP em uma etapa futura

> **Projeto privado:** este repositório é privado e o produto permanece em
> desenvolvimento. Conteúdos, escopo e identidade ainda podem evoluir.
