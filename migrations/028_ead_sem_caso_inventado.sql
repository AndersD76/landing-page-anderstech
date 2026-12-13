-- ── EAD sem "Caso real" inventado (13/12/2026) ───────────────────────────────
-- As aulas traziam 58 blocos "Caso real" com empresa, pessoa e número sem fonte
-- (alguns citando empresas reais com resultado atribuído a elas), bem no meio da
-- aula grátis, logo antes da oferta do curso. Regra 3 do CLAUDE.md: nada inventado.
-- Cada bloco vira "Exemplo", com o mesmo ensinamento e sem número nem empresa.
-- O texto novo é o mesmo de ead/seed-course*.js. Só UPDATE de texto, nada apagado
-- de tabela. Bloco que não bater com a seed (aula editada no banco) é retirado da
-- aula pelo penúltimo UPDATE, e o último garante que o rótulo não sobra em lugar
-- nenhum. test/integracao/aula-gratis.mjs roda esta migração sobre uma aula antiga.
-- (Sem ponto e vírgula nos textos: o executor de migrações divide por ele.)

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Em 2019, a Tramontina — gigante gaucha d[^<]*</p>', 'Exemplo</div>\1<p>Numa indústria com várias fábricas, o mesmo SGQ em todas as unidades permite comparar resultados e levar para as outras o que deu certo numa delas. A padronização é o que sustenta a qualidade quando a produção cresce.</p>')
 WHERE conteudo LIKE '%Em 2019, a Tramontina — gigante gaucha d%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*A WEG, multinacional catarinense de moto[^<]*</p>', 'Exemplo</div>\1<p>Numa indústria que reconhece as ideias de melhoria vindas do chão de fábrica, os operadores passam a propor mudanças nos próprios processos. O engajamento vem da participação real, não só do treinamento formal, e é isso que transforma qualidade em cultura.</p>')
 WHERE conteudo LIKE '%A WEG, multinacional catarinense de moto%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*A Gerdau, maior produtora de acos longos[^<]*</p>', 'Exemplo</div>\1<p>Uma empresa que integra ISO 9001, ISO 14001 e ISO 45001 num sistema único aproveita a mesma estrutura de cláusulas do Anexo SL. Com um roteiro comum, a auditoria interna cobre as três normas de uma vez e as boas práticas passam de uma área para outra com menos esforço.</p>')
 WHERE conteudo LIKE '%A Gerdau, maior produtora de acos longos%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*A Marcopolo, fabricante gaucha de onibus[^<]*</p>', 'Exemplo</div>\1<p>Na transição da versão de 2008 para a de 2015, muitas empresas aproveitaram para trocar o manual da qualidade extenso, que ninguém lia, por uma documentação enxuta e ligada ao dia a dia. A mentalidade de risco, antes implícita, passou a orientar as decisões.</p>')
 WHERE conteudo LIKE '%A Marcopolo, fabricante gaucha de onibus%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*A Tupy S\.A\., maior fabricante mundial de[^<]*</p>', 'Exemplo</div>\1<p>Uma indústria de autopeças que acompanha as questões externas da cláusula 4.1 percebe cedo uma mudança de mercado, como a eletrificação dos veículos, e redireciona investimentos antes que a demanda caia. A análise de contexto vira ferramenta de estratégia, não só um documento para a auditoria.</p>')
 WHERE conteudo LIKE '%A Tupy S.A., maior fabricante mundial de%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*A Randon S\.A\., fabricante gaucha de impl[^<]*</p>', 'Exemplo</div>\1<p>Uma fabricante que leva a análise de riscos da cláusula 6.1 para o planejamento estratégico tem ações preparadas quando a demanda cai: buscar outros mercados, reduzir custos de forma controlada e manter o investimento no que importa. O risco previsto vira plano, não surpresa.</p>')
 WHERE conteudo LIKE '%A Randon S.A., fabricante gaucha de impl%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma metalúrgica no interior de São Paulo[^<]*</p>', 'Exemplo</div>\1<p>Numa metalúrgica, a etiqueta de calibração de um instrumento de inspeção ficava escondida pela capa de proteção, e a calibração venceu sem ninguém notar. Peças fora da tolerância chegaram ao cliente. Um controle simples de vencimentos, com aviso antes da data, teria evitado a devolução e a perda de confiança.</p>')
 WHERE conteudo LIKE '%Uma metalúrgica no interior de São Paulo%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma empresa de serviços de engenharia ac[^<]*</p>', 'Exemplo</div>\1<p>Numa empresa de serviços de engenharia, o vendedor prometeu um prazo sem consultar a equipe técnica, e uma aprovação externa necessária levava mais tempo que o prazo inteiro. A obra atrasou e houve multa. A análise crítica dos requisitos antes de aceitar o pedido existe para pegar exatamente isso.</p>')
 WHERE conteudo LIKE '%Uma empresa de serviços de engenharia ac%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma indústria de laticínios recebeu uma [^<]*</p>', 'Exemplo</div>\1<p>Numa indústria de laticínios, uma reclamação de sabor foi rastreada pelo lote até o fornecedor, a linha e o turno de produção. Com a rastreabilidade em ordem, o recolhimento atingiu só as unidades afetadas, e não toda a produção do período.</p>')
 WHERE conteudo LIKE '%Uma indústria de laticínios recebeu uma %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*A Tigre S\.A\., fabricante catarinense de [^<]*</p>', 'Exemplo</div>\1<p>Empresas que mantêm a certificação por muitos anos costumam tratar o SGQ como a forma de operar, e não como projeto com data de fim. Os indicadores da qualidade entram no painel de gestão do dia a dia, sem uma reunião de qualidade separada.</p>')
 WHERE conteudo LIKE '%A Tigre S.A., fabricante catarinense de %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabricante de autopeças em Sorocaba/[^<]*</p>', 'Exemplo</div>\1<p>Numa fabricante de autopeças, as auditorias internas cobriam só a produção, e expedição, compras e RH nunca eram auditados. A certificadora considerou o programa insuficiente. O programa precisa cobrir todos os processos do escopo, com frequência definida pela importância e pelo histórico de cada um.</p>')
 WHERE conteudo LIKE '%Uma fabricante de autopeças em Sorocaba/%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Ana, coordenadora de qualidade de uma in[^<]*</p>', 'Exemplo</div>\1<p>Uma coordenadora de qualidade montou o programa anual a partir do histórico: o setor que concentrava a maior parte das não conformidades passou a ser auditado com mais frequência que os demais. É o pensamento baseado em risco aplicado ao programa de auditoria.</p>')
 WHERE conteudo LIKE '%Ana, coordenadora de qualidade de uma in%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Carlos, gestor de qualidade de uma distr[^<]*</p>', 'Exemplo</div>\1<p>Depois de uma reclamação crítica de cliente, um gestor de qualidade delimitou a auditoria a um processo, uma unidade e um período curto, com critérios claros. O escopo enxuto permitiu achar a causa em poucas horas, em vez de espalhar o esforço pela empresa inteira.</p>')
 WHERE conteudo LIKE '%Carlos, gestor de qualidade de uma distr%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Patricia, gestora do programa de auditor[^<]*</p>', 'Exemplo</div>\1<p>Numa rede logística, parte das auditorias planejadas não acontecia porque os auditores viviam ocupados com a operação. A gestora formou auditores de reserva e passou a prever datas alternativas no cronograma. O programa só vale se for executável.</p>')
 WHERE conteudo LIKE '%Patricia, gestora do programa de auditor%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma auditora experiente recebeu os docum[^<]*</p>', 'Exemplo</div>\1<p>Ao revisar os documentos antes da auditoria, uma auditora notou que um procedimento de manutenção estava desatualizado e citava um equipamento já desativado. Chegou com a pergunta certa preparada. A análise documental prévia direciona a auditoria para onde está o risco.</p>')
 WHERE conteudo LIKE '%Uma auditora experiente recebeu os docum%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Maria, auditora-líder experiente, recebe[^<]*</p>', 'Exemplo</div>\1<p>Uma auditora-líder elaborou e enviou o plano de auditoria assim que recebeu o escopo. No dia, os entrevistados sabiam seus horários, a sala estava reservada e o acesso aos sistemas estava liberado. Plano enviado com antecedência evita tempo perdido e reduz a resistência.</p>')
 WHERE conteudo LIKE '%Maria, auditora-líder experiente, recebe%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Em uma auditoria de laboratório, o audit[^<]*</p>', 'Exemplo</div>\1<p>Numa auditoria de laboratório, o auditor pediu o último resultado fora de especificação e perguntou o que foi feito. A ação corretiva não foi encontrada. Uma pergunta de rastreamento, que parte de um registro real, revela mais que um item de checklist respondido com sim ou não.</p>')
 WHERE conteudo LIKE '%Em uma auditoria de laboratório, o audit%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Em uma indústria alimentícia, o auditor [^<]*</p>', 'Exemplo</div>\1<p>Para verificar registros de temperatura de câmaras frias, o auditor não escolheu só os mais recentes. Incluiu os meses mais quentes, o turno da noite e um período com manutenção no equipamento. A amostragem dirigida ao risco revelou desvios que a amostra por conveniência esconderia.</p>')
 WHERE conteudo LIKE '%Em uma indústria alimentícia, o auditor %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Numa auditoria interna em uma distribuid[^<]*</p>', 'Exemplo</div>\1<p>Numa auditoria interna, a auditora-líder chegou cedo, apresentou escopo e agenda de forma simples e começou destacando pontos positivos que tinha observado. O clima mudou logo na abertura, e a equipe passou a colaborar em vez de se defender.</p>')
 WHERE conteudo LIKE '%Numa auditoria interna em uma distribuid%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Na auditoria de uma cooperativa agricola[^<]*</p>', 'Exemplo</div>\1<p>Numa cooperativa, o auditor começou a entrevista com uma pergunta ampla sobre como o operador controlava a secagem dos grãos e foi afunilando até pedir os registros. A técnica do funil deixa a pessoa falar primeiro e leva às evidências sem soar como interrogatório.</p>')
 WHERE conteudo LIKE '%Na auditoria de uma cooperativa agricola%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Numa metalúrgica em Caxias do Sul, o aud[^<]*</p>', 'Exemplo</div>\1<p>Um auditor quase abriu uma não conformidade porque o operador não sabia recitar a política da qualidade. Antes, perguntou qual era o foco da empresa em qualidade, e a resposta mostrou que o operador entendia o essencial. Conscientização é entender o que a política significa no trabalho, não decorar o texto.</p>')
 WHERE conteudo LIKE '%Numa metalúrgica em Caxias do Sul, o aud%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Numa auditoria de uma indústria de embal[^<]*</p>', 'Exemplo</div>\1<p>Na reunião de encerramento, o gerente contestou uma não conformidade sobre calibração. O auditor manteve a calma e se dispôs a revisar a constatação se a evidência fosse apresentada naquele momento. Decidir pela evidência, e não pela discussão, protege a credibilidade da auditoria.</p>')
 WHERE conteudo LIKE '%Numa auditoria de uma indústria de embal%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Em uma metalúrgica de médio porte, o aud[^<]*</p>', 'Exemplo</div>\1<p>Numa metalúrgica, os operadores ficaram tensos com a auditoria. O auditor parou de perguntar e passou alguns minutos só observando o processo. Quando voltou às perguntas, as respostas vieram mais detalhadas e honestas. Observar antes de perguntar reduz a defesa de quem é auditado.</p>')
 WHERE conteudo LIKE '%Em uma metalúrgica de médio porte, o aud%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Era terça-feira de manhã na planta de pa[^<]*</p>', 'Exemplo</div>\1<p>Um supervisor recebeu o auditor de braços cruzados, cansado da mesma rotina de todo ano. O auditor deixou a prancheta de lado e pediu que ele explicasse como o processo funciona na prática, reconhecendo a experiência dele. A resistência diminuiu quando o auditado se sentiu respeitado.</p>')
 WHERE conteudo LIKE '%Era terça-feira de manhã na planta de pa%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Na MetalSul, o gestor do programa de aud[^<]*</p>', 'Exemplo</div>\1<p>Com muitos processos para cobrir e poucos auditores, o gestor do programa não dividiu as auditorias por igual. O processo especial, com histórico de não conformidades e operação noturna, recebeu mais auditorias e o auditor mais experiente. Os processos estáveis ficaram com frequência menor.</p>')
 WHERE conteudo LIKE '%Na MetalSul, o gestor do programa de aud%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Fernanda era auditora interna há dois an[^<]*</p>', 'Exemplo</div>\1<p>Uma auditora interna recebeu a tarefa de auditar um setor chefiado por um amigo próximo. Antes de começar, declarou a relação ao gestor do programa, que registrou a situação e decidiu como conduzir. Declarar o conflito de interesse protege a imparcialidade e a própria auditora.</p>')
 WHERE conteudo LIKE '%Fernanda era auditora interna há dois an%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Foi durante a observação no chão de fábr[^<]*</p>', 'Exemplo</div>\1<p>Acompanhando o operador de um torno, a auditora percebeu que a frequência de inspeção praticada não era a do procedimento. A constatação só apareceu porque ela observou o trabalho real, em vez de apenas perguntar. A observação no posto de trabalho é uma das fontes de evidência mais fortes.</p>')
 WHERE conteudo LIKE '%Foi durante a observação no chão de fábr%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Lucas tinha 26 anos e era sua segunda au[^<]*</p>', 'Exemplo</div>\1<p>Um auditor iniciante achou um formulário preenchido a lápis e quis registrar uma não conformidade. O auditor-líder perguntou qual requisito tinha sido descumprido, e nenhum procedimento proibia aquilo. Toda constatação precisa de um critério: sem requisito, não há não conformidade.</p>')
 WHERE conteudo LIKE '%Lucas tinha 26 anos e era sua segunda au%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma distribuidora de bebidas de Ribeirao[^<]*</p>', 'Exemplo</div>\1<p>Numa distribuidora, cada gerente otimizava o próprio setor: o comercial vendia sem olhar a capacidade, a logística segurava cargas para economizar frete e o financeiro bloqueava pedidos. O cliente sentia o atrito entre as áreas. A visão por processos liga os setores pelo resultado que o cliente recebe.</p>')
 WHERE conteudo LIKE '%Uma distribuidora de bebidas de Ribeirao%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de autopeças de Betim \(MG\) e[^<]*</p>', 'Exemplo</div>\1<p>Numa fábrica de autopeças, o gerente achava desnecessário desenhar um processo que conhecia de cor. Ao preencher o diagrama tartaruga, a equipe descobriu que parte dos operadores nunca tinha recebido o treinamento previsto. Desenhar o processo revela o que a memória não mostra.</p>')
 WHERE conteudo LIKE '%Uma fabrica de autopeças de Betim (MG) e%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma indústria de embalagens plasticas de[^<]*</p>', 'Exemplo</div>\1<p>Ao fazer o SIPOC de um processo de extrusão, o gerente listou os fornecedores que conhecia. O operador mais experiente apontou um que ninguém tinha lembrado: a manutenção, que entrega a máquina funcionando. Fazer o SIPOC com quem executa revela entradas críticas esquecidas.</p>')
 WHERE conteudo LIKE '%Uma indústria de embalagens plasticas de%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de móveis de Arapongas \(PR\) [^<]*</p>', 'Exemplo</div>\1<p>Numa fábrica de móveis, o fluxograma do processo atual mostrou que a peça percorria um longo caminho e passava por vários estoques intermediários antes da montagem. O fluxograma do processo desejado reorganizou o layout em células, e o tempo de produção caiu. Ver o fluxo desenhado mostra o desperdício que o dia a dia esconde.</p>')
 WHERE conteudo LIKE '%Uma fabrica de móveis de Arapongas (PR) %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma rede de oficinas mecânicas de Belo H[^<]*</p>', 'Exemplo</div>\1<p>Uma rede de oficinas media só o faturamento, que parecia bom. Quando passou a medir o retrabalho, os serviços refeitos sem cobrança e a produtividade por mecânico, descobriu um custo escondido relevante. Um indicador sozinho pode esconder o problema que outro revela.</p>')
 WHERE conteudo LIKE '%Uma rede de oficinas mecânicas de Belo H%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de calcados de Franca \(SP\) m[^<]*</p>', 'Exemplo</div>\1<p>Numa fábrica de calçados, o refugo medido uma vez por mês parecia estável. Medido todos os dias, mostrou picos num dia da semana em que operadores menos experientes cobriam folgas. A ação foi simples: colocar alguém experiente ao lado deles nesses dias. A frequência da medição decide o que você consegue ver.</p>')
 WHERE conteudo LIKE '%Uma fabrica de calcados de Franca (SP) m%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de peças automotivas de Jund[^<]*</p>', 'Exemplo</div>\1<p>Numa fábrica, os painéis de indicadores ficavam nas telas, mas eram atualizados uma vez por mês e ninguém discutia os números. A mudança veio com uma reunião diária curta no chão de fábrica, com o quadro atualizado por turno e ações definidas ali mesmo. Indicador só gera resultado quando alguém age sobre ele.</p>')
 WHERE conteudo LIKE '%Uma fabrica de peças automotivas de Jund%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma indústria de plasticos de Joinville [^<]*</p>', 'Exemplo</div>\1<p>Numa indústria de porte médio, a diretoria achava que BSC era coisa de multinacional. Um painel enxuto, com poucos indicadores por perspectiva, ligou a meta financeira à satisfação do cliente, aos processos e ao aprendizado da equipe. O BSC funciona em empresa menor quando é simples.</p>')
 WHERE conteudo LIKE '%Uma indústria de plasticos de Joinville %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de peças estampadas de Guaru[^<]*</p>', 'Exemplo</div>\1<p>Numa fábrica de peças estampadas, havia muitos tipos de defeito e a vontade era atacar todos de uma vez. O gráfico de Pareto mostrou que poucos defeitos respondiam pela maior parte das rejeições. Com foco neles e análise de causa, o refugo caiu de forma consistente.</p>')
 WHERE conteudo LIKE '%Uma fabrica de peças estampadas de Guaru%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma empresa de manutenção industrial de [^<]*</p>', 'Exemplo</div>\1<p>Uma empresa de manutenção tinha mais demandas de melhoria do que capacidade e priorizava pelo cliente que reclamava mais alto. Com a matriz GUT pontuada pela equipe, o problema mais reclamado ficou longe do topo, e o mais grave ganhou prioridade. Critério explícito vence a decisão pelo barulho.</p>')
 WHERE conteudo LIKE '%Uma empresa de manutenção industrial de %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de alimentos congelados de C[^<]*</p>', 'Exemplo</div>\1<p>Uma fábrica de alimentos congelados tratava a contaminação só depois que o problema chegava ao cliente. Com o FMEA do processo de embalagem, identificou os modos de falha de maior risco, como selagem incompleta e detector de metais sem verificação, e agiu antes. O FMEA troca a reação pela prevenção.</p>')
 WHERE conteudo LIKE '%Uma fabrica de alimentos congelados de C%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma metalúrgica de Caxias do Sul \(RS\) gi[^<]*</p>', 'Exemplo</div>\1<p>Numa metalúrgica, ciclos de PDCA reduziram o refugo da pintura, mas o novo método não foi padronizado. Quando o supervisor saiu de férias, o substituto voltou ao jeito antigo e o refugo subiu de novo. Sem a etapa de padronizar, a melhoria depende de uma pessoa e não do processo.</p>')
 WHERE conteudo LIKE '%Uma metalúrgica de Caxias do Sul (RS) gi%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma construtora de Goiania \(GO\) fazia pl[^<]*</p>', 'Exemplo</div>\1<p>Numa construtora, a maior parte das ações definidas em reunião não era concluída. O campo quem trazia o nome de um setor, o quando dizia o mais rápido possível e o como ficava em branco. Com o 5W2H preenchido de verdade, com nome, data e método, as ações passaram a ser concluídas.</p>')
 WHERE conteudo LIKE '%Uma construtora de Goiania (GO) fazia pl%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma indústria de componentes eletrônicos[^<]*</p>', 'Exemplo</div>\1<p>Numa indústria de componentes eletrônicos, as instruções de trabalho eram longas, em texto corrido, e ninguém lia. Ao virar instruções visuais de uma página, com fotos e parâmetros em destaque, os erros por procedimento não seguido caíram. A instrução precisa ser mais fácil de seguir do que de ignorar.</p>')
 WHERE conteudo LIKE '%Uma indústria de componentes eletrônicos%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma fabrica de cosmeticos de Recife \(PE\)[^<]*</p>', 'Exemplo</div>\1<p>Uma fábrica guardava os documentos em pastas físicas e gastava tempo e dinheiro com impressão. Ao migrar para uma pasta digital organizada, com permissões e controle de versão, achar um documento ficou rápido e os apontamentos por documento obsoleto sumiram das auditorias. O controle de documentos não precisa de sistema caro.</p>')
 WHERE conteudo LIKE '%Uma fabrica de cosmeticos de Recife (PE)%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma indústria têxtil de Blumenau \(SC\) im[^<]*</p>', 'Exemplo</div>\1<p>Numa indústria têxtil, as ferramentas de gestão foram implantadas e, meses depois, tudo parou: quem relatava problema era repreendido e o dono não participava das reuniões de indicadores. Quando a liderança passou a ir ao chão de fábrica e a reconhecer as sugestões, o sistema voltou a andar. Ferramenta sem liderança não se sustenta.</p>')
 WHERE conteudo LIKE '%Uma indústria têxtil de Blumenau (SC) im%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma empresa de embalagens de São Jose do[^<]*</p>', 'Exemplo</div>\1<p>Uma empresa de embalagens aplicou o plano de noventa dias num processo de impressão. O SIPOC mostrou fornecedores internos desalinhados, o fluxograma revelou esperas longas e a análise de causa apontou a viscosidade da tinta como origem da maior parte do refugo. Um processo bem escolhido mostra resultado dentro do prazo.</p>')
 WHERE conteudo LIKE '%Uma empresa de embalagens de São Jose do%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Em 1948, a Toyota Motor Corporation come[^<]*</p>', 'Exemplo</div>\1<p>O 5S nasceu nas fábricas japonesas como cuidado com a organização e a limpeza do local de trabalho. A ideia central é que, com o ambiente limpo e organizado, os problemas aparecem. Organização e limpeza não são fins em si mesmos, são ferramentas para tornar problemas visíveis.</p>')
 WHERE conteudo LIKE '%Em 1948, a Toyota Motor Corporation come%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Numa fábrica de componentes plásticos em[^<]*</p>', 'Exemplo</div>\1<p>Em muitas fábricas, o 5S é implantado mais de uma vez e morre em poucos meses. O que costuma mudar o resultado é a direção participar das auditorias e manter a própria sala como referência. O exemplo da liderança é o que sustenta o programa.</p>')
 WHERE conteudo LIKE '%Numa fábrica de componentes plásticos em%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Carlos, supervisor de produção numa fábr[^<]*</p>', 'Exemplo</div>\1<p>Um supervisor cético com o 5S resolveu medir o tempo que a equipe gastava procurando ferramentas e materiais antes e depois da organização. A economia de tempo por turno, somada ao longo do ano, convenceu mais do que qualquer apresentação. Medir o antes e o depois transforma opinião em fato.</p>')
 WHERE conteudo LIKE '%Carlos, supervisor de produção numa fábr%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Dona Marta, encarregada da ferramentaria[^<]*</p>', 'Exemplo</div>\1<p>Uma encarregada de ferramentaria guardava ferramentas havia anos por garantia. No primeiro Seiri, descobriu que boa parte do armário era item sem uso. Com o descarte e o shadow board, passou a saber exatamente o que tinha, e o espaço liberado virou área de trabalho.</p>')
 WHERE conteudo LIKE '%Dona Marta, encarregada da ferramentaria%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*José Ricardo, operador de torno CNC numa[^<]*</p>', 'Exemplo</div>\1<p>Um operador de torno que passou a fazer a verificação rápida de limpeza da máquina encontrou um vazamento de óleo que ninguém tinha visto. O reparo foi barato, e a quebra que ele evitou seria muito mais cara. Limpar é inspecionar.</p>')
 WHERE conteudo LIKE '%José Ricardo, operador de torno CNC numa%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Anderson, diretor de uma fábrica de plás[^<]*</p>', 'Exemplo</div>\1<p>No Dia D, o diretor limpou o chão junto com os operadores. A mensagem foi clara: o 5S é importante para a direção também. Atitudes assim são lembradas pela equipe muito depois do evento.</p>')
 WHERE conteudo LIKE '%Anderson, diretor de uma fábrica de plás%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Fernanda, analista de qualidade de uma i[^<]*</p>', 'Exemplo</div>\1<p>Uma analista de qualidade fixou a foto do estado padrão em cada setor. Os operadores passaram a se corrigir sozinhos, porque qualquer um via o que estava fora do lugar. O custo foi baixo e a fiscalização deixou de ser necessária.</p>')
 WHERE conteudo LIKE '%Fernanda, analista de qualidade de uma i%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Um auditor da ANVISA visitou uma indústr[^<]*</p>', 'Exemplo</div>\1<p>Numa indústria de alimentos com boa gestão visual, um auditor externo consegue entender a fábrica antes de pedir qualquer documento: onde fica cada área, o que está liberado, o que está bloqueado e quando foi a última limpeza. A gestão visual economiza tempo e transmite confiança.</p>')
 WHERE conteudo LIKE '%Um auditor da ANVISA visitou uma indústr%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*O "Torneio 5S" de uma metalúrgica em Pir[^<]*</p>', 'Exemplo</div>\1<p>Numa metalúrgica, as áreas passaram a disputar um reconhecimento simbólico mensal pelo melhor resultado na auditoria 5S. A nota média subiu ao longo do tempo e as pessoas passaram a ter orgulho do próprio ambiente de trabalho. O orgulho é o combustível da disciplina.</p>')
 WHERE conteudo LIKE '%O "Torneio 5S" de uma metalúrgica em Pir%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Roberto, gerente de qualidade de uma fáb[^<]*</p>', 'Exemplo</div>\1<p>Um gerente de qualidade percebeu que os operadores tinham medo da auditoria 5S. Passou a começar pelo que estava bom e só depois apontar o que melhorar. Com o tempo, os próprios operadores passaram a chamá-lo para mostrar melhorias que fizeram por conta própria.</p>')
 WHERE conteudo LIKE '%Roberto, gerente de qualidade de uma fáb%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Cláudia, coordenadora de qualidade em um[^<]*</p>', 'Exemplo</div>\1<p>Quando o gráfico de evolução do 5S de cada setor passou a ser mostrado na reunião geral, surgiu uma competição saudável. A área que sempre ficava por último decidiu virar a melhor e conseguiu. Ver o próprio número ao lado dos outros mobiliza a equipe.</p>')
 WHERE conteudo LIKE '%Cláudia, coordenadora de qualidade em um%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Uma indústria de plásticos em Caxias do [^<]*</p>', 'Exemplo</div>\1<p>Numa indústria de plásticos, a nota do 5S caiu quando o turno da noite mudou sem treinar os novos operadores. O comitê fez um mutirão curto, retomou as auditorias semanais e criou um padrinho de 5S para quem chega. O 5S precisa de proteção contra a rotatividade.</p>')
 WHERE conteudo LIKE '%Uma indústria de plásticos em Caxias do %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real</div>(\s*)<p>\s*Seu Marcos, dono da metalúrgica de Novo [^<]*</p>', 'Exemplo</div>\1<p>Muita gente acha que melhoria exige software caro ou máquina importada. O 5S começa com recursos simples, como um shadow board e etiquetas vermelhas impressas no escritório. O ganho maior é a equipe aprender a pensar em padrão, e isso abre caminho para as outras melhorias.</p>')
 WHERE conteudo LIKE '%Seu Marcos, dono da metalúrgica de Novo %';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, 'Caso real — MetalForte, Caxias do Sul \(RS\)</div>(\s*)<p>[^<]*</p>', 'Exemplo</div>\1<p>Uma usinagem de precisão começou pelo diagnóstico e descobriu que boa parte dos requisitos já era atendida na prática, só faltava documentar. Construiu o SGQ a partir dos processos que já existiam, deixou o sistema rodar alguns meses gerando registros e só então passou pela auditoria interna, pela análise crítica e pelas duas fases da certificação. Pular a etapa de operação é o atalho que mais reprova.</p>')
 WHERE conteudo LIKE '%Caso real — MetalForte, Caxias do Sul (RS)%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<strong>Caso real numa indústria alimentícia:</strong>', '<strong>Exemplo numa indústria alimentícia:</strong>')
 WHERE conteudo LIKE '%<strong>Caso real numa indústria alimentícia:</strong>%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="example"><strong>Caso real — empresa de médio porte de Campinas \(SP\):</strong>.*?</ul></div>', '<div class="example"><strong>Exemplo: o plano de 90 dias na expedição de pedidos</strong><br>
Veja como o roteiro do curso se aplica a um processo de expedição:<br>
<ul>
<li><strong>SIPOC:</strong> mostra de onde vêm os atrasos de entrega, por exemplo informação incompleta vinda do comercial</li>
<li><strong>KPI:</strong> OTIF (On Time In Full), medido logo no início para servir de base de comparação</li>
<li><strong>Ishikawa + 5 Porquês:</strong> chegam à causa raiz, como pedido que entra no sistema sem a especificação de embalagem e gera retrabalho na expedição</li>
<li><strong>5W2H:</strong> campo obrigatório de embalagem no sistema e checklist de conferência do pedido</li>
<li><strong>Depois de 90 dias:</strong> nova medição do OTIF e do retrabalho, comparada com a base. É essa comparação que mostra se a ação funcionou</li>
</ul></div>')
 WHERE conteudo LIKE '%<div class="example"><strong>Caso real — empresa de médio porte de Campinas (SP):</strong>%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="kpi-grid"><div class="kpi-card"><div class="kpi-value">72%→94%</div>.*?Da teoria ao resultado</div></div></div>', '')
 WHERE conteudo LIKE '%<div class="kpi-grid"><div class="kpi-card"><div class="kpi-value">72%→94%%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="example"><strong>Caso real:</strong> Uma fábrica de móveis de Bento[^<]*</div>', '<div class="example"><strong>Exemplo:</strong> Numa fábrica de móveis, o Seiri liberou uma área grande só com o descarte do que não tinha uso: máquinas desativadas havia anos, retalhos sem classificação, estantes de catálogos de fornecedores que já não existiam e materiais vencidos. O espaço liberado virou área de embalagem e acabou com um gargalo da produção.</div>')
 WHERE conteudo LIKE '%<div class="example"><strong>Caso real:</strong> Uma fábrica de móveis de Bento%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="example"><strong>Caso real:</strong> Numa indústria de alimentos de Ponta Grossa[^<]*</div>', '<div class="example"><strong>Exemplo:</strong> Numa indústria de alimentos, o Seiso feito como inspeção nas linhas de envase gerou muitos relatórios de anomalia já no primeiro mês: vazamentos de ar comprimido, mangueiras com microfissuras, rolamentos com ruído anormal e até um fio elétrico desencapado. Consertar tudo custou bem menos do que custariam as quebras, a parada de linha e o produto perdido.</div>')
 WHERE conteudo LIKE '%<div class="example"><strong>Caso real:</strong> Numa indústria de alimentos de Ponta Grossa%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="example"><strong>Caso real:</strong> Uma indústria gráfica de Blumenau.*?</div>', '<div class="example"><strong>Exemplo:</strong> Numa indústria gráfica, a nota do 5S subiu bem nos primeiros meses. Então o gerente de produção foi transferido, o substituto não acreditava no programa e a nota despencou. A empresa só se recuperou quando o diretor assumiu as auditorias e cobrou o novo gerente. Lição: a sustentação depende da <strong>estrutura</strong> (auditorias, metas, reconhecimento), não de uma única pessoa.</div>')
 WHERE conteudo LIKE '%<div class="example"><strong>Caso real:</strong> Uma indústria gráfica de Blumenau%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="example"><strong>Caso real:</strong> Uma metalúrgica de Piracicaba[^<]*</div>', '<div class="example"><strong>Exemplo:</strong> Uma metalúrgica criou um torneio 5S entre as áreas de produção, com uma estrela mensal no quadro para a vencedora e uma confraternização para a área com mais estrelas no semestre. Com o tempo, a nota média subiu e as pessoas passaram a ter mais orgulho do ambiente de trabalho.</div>')
 WHERE conteudo LIKE '%<div class="example"><strong>Caso real:</strong> Uma metalúrgica de Piracicaba%';

UPDATE ead_lessons SET conteudo = regexp_replace(conteudo, '<div class="narration"><div class="narrator">(?:<[^>]*>)*\s*Caso real</div>\s*<p>[^<]*</p>\s*</div>', '', 'g')
 WHERE conteudo LIKE '%Caso real%';

UPDATE ead_lessons SET conteudo = replace(conteudo, 'Caso real', 'Exemplo') WHERE conteudo LIKE '%Caso real%';
