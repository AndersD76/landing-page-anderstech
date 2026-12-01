// Tarefas e decisões do dono (tabela tarefas_dono, migração 022).
//
// 01/12/2026: o que depende do Daniel aparece no painel de crescimento (aba Crescimento do
// Prospecta), nunca por e-mail ou WhatsApp. Cada item é algo de menos de 10 minutos, com o
// passo a passo de clique. A lista nasce aqui; o banco guarda só o status.
// Item novo: acrescentar aqui. Item que deixou de fazer sentido: tirar daqui (o status
// antigo fica no banco, mas some do painel).

export const TAREFAS = [
  {
    chave: 'ads-ead-ligar',
    tipo: 'decisao',
    minutos: 2,
    titulo: 'Ligar a campanha de Google Ads dos cursos EAD (R$ 10 por dia)?',
    passos: 'A campanha está pronta e pausada (palavras de busca nacional como "curso auditor interno ISO 9001"). '
      + 'O EAD é o único produto com mercado no Brasil inteiro e hoje recebe quase nenhuma visita. '
      + 'Aprovar não liga nada sozinho: depois de aprovar, importe os arquivos da aba Mídia de /admin/operacao '
      + 'no Google Ads Editor e ative só a campanha EAD. O relatório D7 do painel diz se mantém, ajusta ou pausa.',
  },
  {
    chave: 'perfil-google',
    tipo: 'tarefa',
    minutos: 10,
    titulo: 'Criar ou conferir o Perfil da Empresa no Google (Google Meu Negócio)',
    passos: '1. Abra business.google.com e entre com a conta Google da empresa. '
      + '2. Clique em "Adicionar empresa" (ou abra o perfil, se já existir). '
      + '3. Nome: Anders Tech. Categoria: Consultor de negócios. '
      + '4. Use exatamente o endereço, o telefone e o site do rodapé de anderstech.net. '
      + '5. Escolha a verificação que o Google oferecer (vídeo ou cartão). '
      + 'É a vitrine grátis que aparece em "consultoria ISO 9001 Passo Fundo" e no Maps.',
  },
  {
    chave: 'diretorios-gratis',
    tipo: 'tarefa',
    minutos: 10,
    titulo: 'Cadastrar a Anders Tech em 2 diretórios grátis (Solutudo e Apontador)',
    passos: '1. Abra /admin/organico, aba "Alvos de link": o texto de cadastro de cada diretório está pronto. '
      + '2. Em solutudo.com.br e em apontador.com.br, clique em "Cadastre sua empresa" e cole o texto. '
      + '3. Use o mesmo endereço e telefone do rodapé do site. '
      + '4. Marque cada um como "link obtido" na mesma aba.',
  },
];
