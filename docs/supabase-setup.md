# Configuração do Supabase

Este guia prepara o backend colaborativo do MesaJusta. A landing page e a
demonstração em `/demo` não dependem do Supabase.

## 1. Criar o projeto

1. Crie uma conta em [supabase.com](https://supabase.com/).
2. No painel, clique em **New project**.
3. Escolha a organização, informe um nome e crie uma senha forte para o banco.
4. Selecione uma região próxima do público e aguarde o provisionamento.

Guarde a senha do banco fora do repositório. Ela não é usada pelo navegador.

## 2. Obter as variáveis públicas

No projeto, abra **Project Settings > API**. Copie:

- **Project URL** para `NEXT_PUBLIC_SUPABASE_URL`;
- **Publishable key** para `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

Use somente a chave publicável no site. Não copie `service_role`, secret key,
senha do banco ou qualquer credencial administrativa para variáveis
`NEXT_PUBLIC_*`.

## 3. Habilitar autenticação anônima

1. Abra **Authentication > Providers**.
2. Localize **Anonymous Sign-Ins**.
3. Ative a opção e salve.

Cada navegador passa a receber um `auth.uid()` próprio, preservado pela sessão
oficial do Supabase. O MesaJusta não armazena tokens manualmente. Antes de uma
abertura pública ampla, ative o CAPTCHA seguindo a
[seção 11](#11-ativar-a-proteção-contra-robôs).

## 4. Executar as migrations

Instale a [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)
e autentique-se:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase db push --dry-run
supabase db push
```

O `project-ref` aparece na URL do painel ou em **Project Settings > General**.
O `--dry-run` permite revisar as alterações antes da aplicação.

A migration versionada em `supabase/migrations/` cria:

- `rooms`, `room_participants`, `bill_items` e `item_allocations`;
- índices, limites, chaves e validações;
- RLS e políticas de leitura;
- funções RPC atômicas para criação, entrada, alocação e status;
- publicação das tabelas necessárias no Realtime.

Execute a migration primeiro em um projeto de desenvolvimento.

## 5. Confirmar o Realtime

A migration adiciona as quatro tabelas à publicação `supabase_realtime`. Para
confirmar no painel:

1. Abra **Database > Replication**.
2. Localize a publicação `supabase_realtime`.
3. Confirme que estão habilitadas:
   `rooms`, `room_participants`, `bill_items` e `item_allocations`.

Se o projeto já tinha alguma dessas tabelas na publicação, a migration ignora
o registro duplicado.

## 6. Configurar o ambiente local

Copie `.env.example` para `.env.local` e preencha apenas os valores públicos:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://SEU_PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=SUA_CHAVE_PUBLICAVEL
```

O `.env.local` está ignorado pelo Git. Reinicie `npm run dev` após alterar as
variáveis.

## 7. Configurar a Netlify

1. Abra o site no painel da Netlify.
2. Acesse **Site configuration > Environment variables**.
3. Adicione `NEXT_PUBLIC_SUPABASE_URL`.
4. Adicione `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
5. Aplique os valores ao contexto de produção desejado.
6. Inicie um novo deploy somente quando quiser publicar a integração.

Não configure secret key ou `service_role` no frontend. Como as variáveis
`NEXT_PUBLIC_*` entram no bundle, elas devem conter apenas credenciais
publicáveis protegidas por RLS.

## 8. Testar localmente

```bash
npm install
npm run lint
npm run test
npm run dev
```

Abra `http://localhost:3000/criar-mesa`, informe o anfitrião, cadastre itens e
crie a mesa. Verifique código, link e QR Code. A conta deve usar apenas centavos
inteiros e bloquear o encerramento enquanto houver valor pendente.

## 9. Testar colaboração

1. Crie a mesa no primeiro navegador.
2. Copie o link exibido.
3. Abra o link em uma janela anônima, outro perfil ou outro celular na mesma
   rede com acesso ao servidor local.
4. Entre com outro nome.
5. Atribua itens em ambos os navegadores.
6. Confirme que participantes, alocações, resumos e progresso mudam em tempo
   real.
7. Desative temporariamente a rede para conferir o estado degradado e use
   **Recarregar dados** após recuperar a conexão.

Perfis separados são importantes: duas abas comuns compartilham a mesma sessão
anônima e representam o mesmo usuário.

## 10. Verificar segurança e RLS

No painel, confirme que RLS está habilitado nas quatro tabelas. Depois valide:

- um usuário autenticado que não participa não consegue consultar uma sala;
- participantes ativos leem somente a própria sala;
- inserts e updates diretos pelo cliente são negados;
- entrada acontece somente por `join_room`;
- alocações próprias passam pelas RPCs atômicas;
- um convidado não altera status nem remove pessoas;
- um participante removido perde escrita;
- uma sala expirada ou encerrada rejeita alterações;
- uma conta pendente não pode ser encerrada.

As funções `SECURITY DEFINER` fixam explicitamente o `search_path`, validam
`auth.uid()` e concedem execução somente à role `authenticated`. Revise as
políticas no **SQL Editor** e use o **Policy Advisor** do Supabase após aplicar
as migrations.

## 11. Ativar a proteção contra robôs

O Cloudflare Turnstile protege a criação de sessões anônimas. O widget aparece
em `/criar-mesa` e `/entrar` somente quando o navegador ainda não tem sessão;
usar ou renovar uma sessão existente não pede verificação.

Siga esta ordem. Ativar o CAPTCHA no Supabase antes de publicar o código com a
site key bloqueia todos os novos visitantes.

1. Na Cloudflare, crie um widget Turnstile para `mesajusta.com.br` e
   `localhost`.
2. Na hospedagem, configure `NEXT_PUBLIC_TURNSTILE_SITE_KEY` com a site key. A
   variável entra no bundle durante o build, então só vale após um novo deploy.
3. Aplique a migration `20261229230000_add_global_ocr_limit.sql` e publique o
   código.
4. Só então, no Supabase, abra as configurações de proteção contra bots do
   Authentication, ative o CAPTCHA, escolha Turnstile e informe a Secret Key.
5. Em uma janela anônima, teste criar mesa, entrar em mesa e ler comanda. Use
   uma janela nova para cada teste, porque a primeira sessão dispensa os demais.

A Secret Key fica somente no painel do Supabase. Não a coloque no código, em
arquivos `.env`, na hospedagem ou em logs.

Para desligar, desative primeiro o CAPTCHA no Supabase e depois remova a site
key e publique novamente.

Com o CAPTCHA ativo no Supabase, o desenvolvimento local que usa o mesmo projeto
também precisa da site key em `.env.local`.

## Solução de problemas

- **"A verificação de segurança não foi aceita":** confirme que a site key e a
  Secret Key são do mesmo widget e que o domínio está autorizado na Cloudflare.
  O erro também aparece se o CAPTCHA estiver ativo no Supabase e o código
  publicado não tiver a site key.
- **O widget não carrega:** confira a conexão e bloqueadores de conteúdo que
  impeçam `challenges.cloudflare.com`.
- **Configuração necessária:** confirme os nomes das variáveis e reinicie o
  servidor.
- **Anonymous sign-ins are disabled:** habilite o provedor anônimo.
- **Mesa não atualiza:** confirme a publicação Realtime e a conexão WebSocket.
- **Permission denied:** aplique todas as migrations e confira se a sessão é
  anônima autenticada.
- **Código não encontrado:** use exatamente oito caracteres; hífen e espaços
  são removidos automaticamente.

