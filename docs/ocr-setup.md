# Configuração do OCR assistido

O OCR do MesaJusta é um preenchimento assistido do formulário de criação. Ele
nunca cria uma sala automaticamente: o anfitrião revisa os itens e usa o botão
normal de criação.

## Arquitetura e fluxo

O navegador reduz a imagem e a envia para `POST /api/ocr/receipt`. A rota:

1. verifica configuração e chave;
2. valida o token da sessão anônima Supabase;
3. valida bytes, MIME, dimensões e tamanho;
4. reserva uma tentativa com `reserve_ocr_attempt`;
5. chama um `ReceiptExtractionProvider`;
6. valida novamente a saída estruturada;
7. finaliza a tentativa com `finish_ocr_attempt`;
8. devolve JSON tipado.

A implementação inicial usa a Responses API da OpenAI. O restante da aplicação
depende da interface do provedor, não diretamente do SDK.

Em `/criar-mesa`, o anfitrião escolhe **Fotografar comanda** ou **Cadastrar
manualmente**. A leitura preenche o mesmo editor do fluxo manual. O usuário
revisa itens, confirma divergências e só então cria a mesa.

## Criar e proteger a API key

1. Acesse o painel da OpenAI e a área de API keys do projeto.
2. Crie uma chave para o ambiente desejado.
3. Guarde-a em um gerenciador de segredos.
4. Configure orçamento e acompanhamento de consumo.

Nunca coloque a chave no código, Git, variáveis `NEXT_PUBLIC_*` ou componentes
client-side.

## Variáveis

```dotenv
OPENAI_API_KEY=
OPENAI_OCR_MODEL=gpt-4o-mini
OPENAI_OCR_FALLBACK_MODEL=
OPENAI_SAFETY_SALT=
OCR_ENABLED=false
```

- `OPENAI_API_KEY`: secreta e obrigatória para leituras.
- `OPENAI_OCR_MODEL`: modelo padrão.
- `OPENAI_OCR_FALLBACK_MODEL`: opcional; habilita a leitura avançada.
- `OPENAI_SAFETY_SALT`: secreta; gera o identificador pseudonimizado.
- `OCR_ENABLED`: somente `true` libera a funcionalidade.

O fallback nunca é automático. A ação **Tentar leitura avançada** aparece
somente após falha ou baixa confiança, exige confirmação e conta como nova
tentativa.

## Configuração local

Adicione as variáveis a `.env.local`, preservando as variáveis do Supabase.
Reinicie `npm run dev` após alterações. Para testar a indisponibilidade:

```dotenv
OCR_ENABLED=false
OPENAI_API_KEY=
```

O site, `/demo`, as salas e o cadastro manual continuam funcionando.

## Migration, tabela e rate limits

A migration `20260726230000_create_ocr_attempt_limits.sql` cria `ocr_attempts`
e as RPCs. A migration `20261229230000_add_global_ocr_limit.sql` acrescenta o
limite global. Revise e aplique:

```bash
npx supabase db push --dry-run
npx supabase db push
```

Cada usuário anônimo pode reservar:

- 5 tentativas por hora;
- 20 tentativas em 24 horas.

Como o login é anônimo, um robô poderia criar usuários para zerar esses limites.
Por isso há também um limite global de 50 reservas em 24 horas, somando todos os
usuários. Um advisory lock de transação, obtido sempre depois do lock por
usuário, impede que reservas simultâneas ultrapassem o total. Reservas que
falham depois também contam.

| Situação | HTTP | Código |
| --- | --- | --- |
| Limite do usuário | 429 | `RATE_LIMITED` |
| Limite global | 429 | `GLOBAL_LIMIT_REACHED` |

Nos dois casos a OpenAI não é chamada e o cadastro manual continua disponível.
Para mudar o limite global, crie uma nova migration que redefina
`reserve_ocr_attempt`.

O CAPTCHA no login anônimo complementa esse limite. A ordem de ativação está em
[Configuração do Supabase](supabase-setup.md#11-ativar-a-proteção-contra-robôs):
widget na Cloudflare, site key na hospedagem, migration e deploy, CAPTCHA no
Supabase e, por fim, teste em janela anônima.

Um `requestId` UUID é único por usuário. Repeti-lo não cria outra reserva nem
dispara automaticamente uma segunda leitura.

`ocr_attempts` guarda somente usuário, horários, status, modo, provedor, modelo,
tamanho, duração, número de itens e código de erro. Não guarda imagem, Base64,
texto extraído, produtos, preços, total, token ou IP. RLS está habilitado e
escrita direta foi revogada.

## Autenticação e identificador de segurança

O navegador assegura uma sessão anônima e envia o access token no header
`Authorization`. A rota valida o token com `auth.getUser(token)` usando a chave
publicável e obtém o usuário autenticado. O código da mesa não autoriza OCR.

Com salt configurado, o identificador enviado ao provedor é:

```text
sha256(auth.uid() + OPENAI_SAFETY_SALT)
```

Nome, código da sala, token e chave Supabase não são enviados ao provedor. Sem
salt, o identificador é omitido.

## Processamento e formatos

No navegador:

- JPEG, PNG, WebP e HEIC/HEIF são aceitos para tentativa de decodificação;
- orientação é aplicada quando suportada;
- transparência recebe fundo branco;
- dimensões são limitadas a 2000 × 3600;
- o resultado vira JPEG sem EXIF;
- qualidade e dimensões são reduzidas em até oito tentativas;
- o arquivo processado fica limitado a 3,5 MB;
- imagens pequenas nunca são ampliadas.

HEIC/HEIF depende do navegador. Se a decodificação falhar, use JPEG, PNG ou
WebP. No servidor, a assinatura binária deve corresponder ao MIME. SVG, PDF,
GIF, executáveis, arquivos vazios e tipos divergentes são rejeitados.

## Saída estruturada e prompt injection

A Responses API recebe a imagem com detalhe alto e usa Structured Outputs com
schema Zod estrito, `store: false`, sem streaming ou ferramentas. O prompt trata
textos, URLs e QR Codes da imagem como dados não confiáveis e manda ignorar
instruções contidas nela.

Mesmo depois do schema, nomes, limites, quantidades, centavos, confiança e
consistência unitária são validados novamente no servidor.

## Reconciliação, taxa e desconto

A revisão compara total, subtotal, taxa de serviço, desconto, soma atual e
diferença, sempre em centavos inteiros. Quando há diferença, o anfitrião precisa
marcar que revisou os valores.

Desconto nunca vira item negativo; aparece como informação e aviso. Taxa de
serviço positiva vira item compartilhado sugerido.

## Privacidade

No MesaJusta, a imagem permanece somente na memória durante o preparo e a
requisição. Ela é enviada ao provedor após o consentimento, mas não vai para
Supabase Storage, banco ou `localStorage`. Object URLs são liberadas ao trocar,
remover ou sair do fluxo.

## Testes

```bash
npm install
npm run lint
npm run test
npm run build
```

Os testes usam fixtures sintéticas e mocks; não chamam a OpenAI.

Roteiro manual com uma comanda fictícia:

1. confirme que o cadastro manual funciona;
2. fotografe ou selecione uma imagem;
3. confirme redução, prévia e consentimento;
4. cancele uma leitura;
5. faça uma leitura padrão;
6. edite itens e confira a diferença;
7. teste o fallback somente se configurado;
8. crie a mesa e valide o fluxo colaborativo.

## Netlify

Em **Site configuration > Environment variables**, adicione:

- `OPENAI_API_KEY` — secreta;
- `OPENAI_OCR_MODEL`;
- `OPENAI_OCR_FALLBACK_MODEL`;
- `OPENAI_SAFETY_SALT` — secreta;
- `OCR_ENABLED`.

Nenhuma usa `NEXT_PUBLIC_`. Um novo deploy será necessário depois da
configuração; este projeto não o executa automaticamente.

## Custos, desativação e limitações

Cada leitura padrão ou avançada pode gerar custo. Configure orçamento e
acompanhe consumo. Para desligar sem afetar o site:

```dotenv
OCR_ENABLED=false
```

Limitações atuais:

- uma imagem por leitura e sem PDF;
- sem armazenamento ou histórico;
- sem recorte ou correção geométrica avançada;
- manuscritos não são requisito;
- qualidade depende da foto e do modelo;
- todo resultado exige revisão humana;
- nenhuma sala é criada automaticamente.
