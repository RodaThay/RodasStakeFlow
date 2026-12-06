# RodasFlow

PWA de gestão de banca e apostas esportivas. O projeto usa Next.js com App Router, Tailwind, Lucide React, Recharts e Supabase. A importação de imagens e a classificação de resultados chamam o Gemini pelo servidor. O painel, o histórico e o GitHub Actions usam a mesma rotina de conferência.

## Primeira configuração

1. Abra a pasta `stakeflow` no VS Code e use Node.js 22 ou superior.
2. No Supabase, abra o **SQL Editor** do projeto e execute o arquivo [supabase/schema.sql](supabase/schema.sql). O script cria as tabelas, políticas RLS e funções. As apostas só podem referenciar bancas e casas do mesmo usuário e da mesma moeda. Reaplique o arquivo em instalações existentes para criar o cache de placares sem perder os registros.
3. No Supabase, em **Authentication → URL Configuration**, configure a URL principal e permita `http://localhost:3000/auth/callback`. Depois da publicação, adicione também a URL HTTPS da Vercel com o mesmo caminho. Se a confirmação por e-mail estiver ativa, abra o link no mesmo navegador usado no cadastro.
4. O arquivo `.env.local` já contém as variáveis do pedido. A lista de variáveis está em [.env.example](.env.example). Mantenha os segredos da aplicação no ambiente.
5. Na raiz de `stakeflow`, execute `npm ci` e `npm run dev`. Abra [http://localhost:3000](http://localhost:3000), crie sua conta e cadastre uma banca em **Configurações**.

## Operação

- Em **Casas de apostas**, cadastre o nome padrão e seus aliases. No dashboard ou histórico, use **Colar / Enviar print** ou cole uma imagem com Ctrl+V. O app aceita PNG, JPEG e WebP de até 3 MB e envia a imagem ao Gemini, sem guardar o arquivo no Supabase. O limite da aplicação é de 100 tentativas por usuário por dia (horário de Brasília), sujeito também à cota do projeto no Gemini. Em um banco existente, execute todo o arquivo `supabase/print-quota-100.sql` no SQL Editor do Supabase antes de publicar a aplicação. O contador registra cada print válido enviado para leitura, inclusive quando o Gemini devolve um erro.
- Quando o print mostra retorno potencial bruto, a aplicação preserva esse valor. Na ausência do valor, calcula stake × odd. Cash out exige o total efetivamente recebido.
- O saldo disponível considera a stake dos bilhetes pendentes como reservada. No momento da baixa, a reserva é substituída pelo lucro ou prejuízo líquido. O saldo inicial da casa é configurável. A unidade percentual usa exclusivamente o saldo inicial da banca. Defina um saldo inicial positivo para habilitar a conversão nesse modo. Uma unidade fixa usa o valor configurado. O cabeçalho e as Configurações permitem criar, editar e apagar bancas. O ajuste de saldo disponível fica separado do saldo inicial. Trocar a moeda mantém os números, remove vínculos com casas da moeda anterior e atualiza o saldo dessas casas. Apagar uma banca exclui as apostas após confirmar a contagem.
- Volume, ROI, acertos, agrupamentos e histórico são filtrados pela data de registro. O ROI usa a stake dos bilhetes liquidados. Taxa de acerto usa greens e reds, incluindo ganhos e perdas parciais, com voids exibidos à parte. Saldo em risco reúne todo o valor pendente da banca e exibe o retorno potencial em aberto. Lucro mensal, gráfico e calendário usam a data da liquidação em horário de Brasília.
- O histórico exporta os resultados filtrados para CSV. O Modo Seleção permite liquidar as pendentes ou excluir as apostas selecionadas. Deletar Todas confirma o total e remove as apostas de todos os períodos da banca ativa, preservando o perfil da banca. Reaplique o schema do Supabase para habilitar as operações em lote. O card **Saldo em risco** gerencia todas as pendentes da banca, independentemente do período. Ele permite editar valores, excluir apostas e liquidar qualquer status, incluindo cash out com o valor recebido.
- Em produção, use o menu de instalação do navegador. No iOS, use **Compartilhar → Adicionar à Tela de Início**. A PWA apresenta uma página offline. A autenticação e os dados da banca usam conexão.

## Vercel e Gemini

Importe o repositório na Vercel com a pasta `stakeflow` como raiz, ou mantenha o conteúdo de `stakeflow` diretamente na raiz do repositório. Selecione o preset Next.js. Para a aplicação web, configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, a chave do Gemini, a chave de serviço do Supabase e a chave da API-Sports. Use os nomes de variáveis em [.env.example](.env.example). A chave opcional do tênis e `CRON_SECRET` também devem ficar no ambiente do servidor.

O ambiente local usa o modelo gemini-3.5-flash-lite, verificado com um bilhete fictício. O Google documenta a descontinuação de gemini-2.5-flash em 1 de dezembro de 2026. Quando GEMINI_MODEL está em branco, a rota tenta o identificador original e, se receber 404, usa gemini-3.5-flash-lite. Defina GEMINI_MODEL=gemini-3.5-flash-lite na Vercel para chamar diretamente o modelo atual. O cadastro manual permanece disponível quando o limite do Gemini é atingido.

## Conferência de resultados

Ao abrir o **Dashboard** ou o **Histórico**, a sessão dispara a conferência e volta a verificar a cada cinco minutos enquanto a página estiver aberta. As duas telas compartilham a trava de cinco minutos no navegador. No Histórico, **Verificar Resultados** dispara uma conferência manual e exibe greens, reds, anuladas e o motivo das pendências. O cache de placares no Supabase é compartilhado pelo site e pelo GitHub Actions.

O endpoint `POST /api/settle-bets` verifica as apostas pendentes da sessão. Um agendador externo também pode chamar o endpoint enviando `x-cron-secret` com o valor de `CRON_SECRET` para verificar todos os usuários. Mantenha esse valor apenas no servidor e no agendador. O GitHub Actions usa o mesmo módulo diretamente, sem precisar chamar a rota.

O campo Esporte da aposta deve identificar a modalidade. Preencha as partidas no formato Time A x Time B e informe a data e a hora de cada seleção nas múltiplas. A consulta usa a data central e os dias vizinhos em UTC para localizar uma partida inequívoca pelos participantes e horário. A tolerância é de três horas, ou oito horas no MMA por causa dos horários de card. O Gemini 3.5 Flash-Lite recebe os placares finais e as seleções. O cálculo local prevalece quando o placar e a linha permitem determinar o resultado com exatidão. Linhas asiáticas de quarto de ponto são divididas nas linhas adjacentes. Em múltiplas, pernas anuladas têm fator 1, uma perda total derruba o bilhete e meias liquidações alteram o retorno bruto. O ajuste automático depende de odds individuais que reproduzam o retorno original. Um cash out é reconhecido pelo comprovante do valor recebido no print ou registrado manualmente.

A API-Sports atende futebol, hóquei, basquete, vôlei, handebol, beisebol, MMA e rugby. Para tênis, configure `API_TENNIS_KEY` da [API Tennis](https://api-tennis.com/documentation). O plano gratuito da API-Sports pode restringir as datas disponíveis. Partidas oficialmente canceladas ou adiadas são anuladas pela regra do RodasFlow. Jogos em andamento, suspensos, sem dados conclusivos ou com mercado ambíguo seguem pendentes.

Sem a chave do provedor da modalidade ou sem uma partida correspondente, a conferência usa `GEMINI_API_KEY` para buscar o placar oficial com Google Search. Esse caminho só aceita uma liquidação quando a resposta confirma o encerramento e cita uma fonte para o placar final. [Grounding com Google Search](https://ai.google.dev/gemini-api/docs/google-search)

## GitHub Actions

Coloque o conteúdo da pasta do projeto na raiz do repositório para o GitHub encontrar [.github/workflows/settle-bets.yml](.github/workflows/settle-bets.yml). Na branch padrão, o workflow é agendado aos 5 e 35 minutos de cada hora. O GitHub pode atrasar a execução. O workflow continua com as abas fechadas. A hospedagem na Vercel Hobby usa o GitHub Actions para as verificações em segundo plano.

Em **Settings → Secrets and variables → Actions**, configure `NEXT_PUBLIC_SUPABASE_URL` em **Variables**. Em **Secrets**, configure `SUPABASE_SERVICE_ROLE_KEY` e `GEMINI_API_KEY`. Inclua `API_SPORTS_KEY` ou `API_TENNIS_KEY` para consultar diretamente os respectivos provedores.

Para testar a classificação sem alterar as apostas, execute `npm run settle -- --dry-run` ou dispare o workflow manualmente com a opção de simulação. A simulação pode consultar os provedores e atualizar o cache.

- [Limites de cron na Vercel](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
- [Agendamento no GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onschedule)
- [Catálogo da API-Sports](https://api-sports.io/)
- [Documentação do API-Football](https://www.api-football.com/documentation-v3)
