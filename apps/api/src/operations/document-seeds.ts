/**
 * Modelos pré-prontos de Documentos por perfil da empresa.
 * Seed idempotente (por kind+nome): nunca sobrescreve modelo editado.
 * Escola acadêmica (Faeter), escola de música (Fermata) e demais empresas
 * recebem conjuntos próprios; nenhum modelo de um perfil vaza para outro.
 */

export type DocumentHeaderConfig = {
  enabled: boolean;
  columns: 1 | 2 | 3;
  logoDataUrl: string;
  logoWidth: number;
  companyText: string;
  numberLabel: string;
  showNumber: boolean;
  backgroundColor?: string;
  textColor?: string;
  accentColor?: string;
  showLogo?: boolean;
  logoAlign?: "left" | "center" | "right";
  textAlign?: "left" | "center" | "right";
  showName?: boolean;
  showSubtitle?: boolean;
  showContacts?: boolean;
  showAddress?: boolean;
  fontScale?: number;
};

export type DocumentSeed = {
  kind: string;
  name: string;
  description: string;
  variables: Array<Record<string, unknown>>;
  body: string;
  header: DocumentHeaderConfig;
};

const header = (numberLabel: string): DocumentHeaderConfig => ({
  enabled: true,
  columns: 3,
  logoDataUrl: "",
  logoWidth: 120,
  companyText: "{{empresa_nome}}\n{{empresa_subtitulo}}\n{{empresa_contatos}}\n{{empresa_endereco}}",
  numberLabel,
  showNumber: true,
});

const v = (key: string, label: string, type = "text", required = false, group = "formulario", source = "manual") =>
  ({ key, label, type, required, group, source });
const cliente = (key: string, label: string, required = false, type = "text") => v(key, label, type, required, "cliente", "contato");
const aluno = (key: string, label: string, required = false, type = "text") => v(key, label, type, required, "cliente", "manual");

const receipt = (school: boolean): DocumentSeed => ({
  kind: "RECEIPT",
  name: school ? "Recibo de mensalidade" : "Recibo de pagamento",
  description: "Recibo simples com valor, referente e forma de pagamento.",
  variables: [
    cliente("nome_cliente", school ? "Nome do aluno/responsável" : "Nome de quem pagou", true),
    cliente("cpf_cnpj", "CPF/CNPJ"),
    v("valor", "Valor recebido", "money", true, "pagamento"),
    v("objetivo", "Referente a", "longtext", true, "objeto"),
    v("forma_pagamento", "Forma de pagamento", "text", true, "pagamento"),
    v("observacoes", "Observações", "longtext", false, "objeto"),
  ],
  body: `RECIBO N.º {{documento}}

Recebemos de {{nome_cliente}}, CPF/CNPJ {{cpf_cnpj}}, a importância de {{valor}}, referente a {{objetivo}}.

Forma de pagamento: {{forma_pagamento}}.

Observações: {{observacoes}}

{{empresa_cidade_uf}}, {{data}}.

{{empresa_nome}}
______________________________`,
  header: header("Recibo n.º"),
});

const quote = (school: boolean): DocumentSeed => ({
  kind: "QUOTE",
  name: school ? "Orçamento de curso" : "Orçamento de prestação de serviços",
  description: "Proposta com itens do catálogo, valor e validade.",
  variables: [
    cliente("nome_cliente", school ? "Nome do interessado" : "Nome do cliente", true),
    cliente("telefone", "Telefone/WhatsApp"),
    cliente("email", "E-mail"),
    v("objetivo", "Objetivo", "longtext", true, "objeto"),
    v("escopo", school ? "Curso/itens" : "Escopo dos serviços", "longtext", true, "objeto", "catalogo"),
    v("valor", "Valor", "money", true, "pagamento", "catalogo"),
    v("forma_pagamento", "Forma de pagamento", "text", true, "pagamento"),
    v("validade", "Validade da proposta", "text", false, "datas"),
  ],
  body: `ORÇAMENTO N.º {{documento}}

Proposta para {{nome_cliente}}
Telefone: {{telefone}} · E-mail: {{email}}

OBJETIVO
{{objetivo}}

ITENS
{{escopo}}

INVESTIMENTO
{{valor}}
Forma de pagamento: {{forma_pagamento}}

Validade desta proposta: {{validade}}`,
  header: header("Orçamento n.º"),
});

const catalog = (kind: string, name: string, description: string): DocumentSeed => ({
  kind,
  name,
  description,
  variables: [
    v("escopo", "Itens do catálogo", "longtext", true, "objeto", "catalogo"),
    v("valor", "Total dos itens selecionados", "money", false, "pagamento", "catalogo"),
    v("observacoes", "Condições/observações", "longtext", false, "objeto"),
  ],
  body: `${name.toUpperCase()}

{{escopo}}

Total dos itens selecionados: {{valor}}

Condições: {{observacoes}}

Valores sujeitos a confirmação no ato da matrícula/contratação.`,
  header: header("Catálogo n.º"),
});

const faeterForm: DocumentSeed = {
  kind: "STUDENT_FORM",
  name: "Ficha do Aluno — Formulário de Matrícula",
  description: "Ficha de matrícula da instituição (teologia, EJA e cursos teológicos), no modelo oficial com cabeçalho editável.",
  variables: [
    v("curso", "Curso", "text", true, "objeto"),
    cliente("nome_cliente", "Nome Completo", true),
    aluno("sexo", "Sexo"),
    aluno("data_nascimento", "Data de Nascimento", false, "date"),
    aluno("naturalidade", "Naturalidade"),
    aluno("nacionalidade", "Nacionalidade"),
    aluno("estado_civil", "Estado Civil"),
    aluno("nome_mae", "Nome da Mãe"),
    aluno("nome_pai", "Nome do Pai"),
    aluno("rg", "RG/Órgão Expedidor"),
    aluno("orgao_expedidor", "Órgão expedidor (complemento)"),
    cliente("cpf_cnpj", "CPF/CNPJ"),
    aluno("cep", "CEP"),
    cliente("endereco", "Endereço", false, "longtext"),
    aluno("numero_apto", "N°/Apto"),
    aluno("bairro", "Bairro"),
    aluno("cidade", "Cidade"),
    aluno("uf", "UF"),
    cliente("telefone", "WhatsApp"),
    cliente("email", "E-mail"),
    aluno("ministerio", "Ministério a que pertence"),
    aluno("quem_indicou", "Nome de quem te indicou"),
    v("observacoes", "Obs", "longtext", false, "objeto"),
  ],
  body: `CURSO: {{curso}}

FORMULÁRIO DE MATRÍCULA

Nome Completo: {{nome_cliente}}
Sexo: {{sexo}}
Data de Nascimento: {{data_nascimento}}
Naturalidade: {{naturalidade}}
Nacionalidade: {{nacionalidade}}
Estado Civil: {{estado_civil}}
Nome da Mãe: {{nome_mae}}
Nome do Pai: {{nome_pai}}
RG/Órgão Expedidor: {{rg}} - {{orgao_expedidor}}
CPF/CNPJ: {{cpf_cnpj}}
CEP: {{cep}}
Endereço: {{endereco}}
N°/Apto: {{numero_apto}}
Bairro: {{bairro}}
Cidade: {{cidade}}
UF: {{uf}}
WhatsApp: {{telefone}}
E-mail: {{email}}
Ministério a que pertence: {{ministerio}}
Nome de quem te indicou: {{quem_indicou}}
Obs: {{observacoes}}`,
  header: { ...header("Matrícula n.º"), showNumber: false },
};

const schoolContract: DocumentSeed = {
  kind: "CONTRACT",
  name: "Contrato de matrícula",
  description: "Contrato de prestação de serviços educacionais da escola.",
  variables: [
    v("curso", "Curso", "text", true, "objeto"),
    cliente("nome_cliente", "Nome do aluno/contratante", true),
    cliente("cpf_cnpj", "CPF", true),
    cliente("endereco", "Endereço", false, "longtext"),
    cliente("telefone", "WhatsApp"),
    cliente("email", "E-mail"),
    aluno("responsavel", "Responsável legal (se aplicável)"),
    aluno("cpf_responsavel", "CPF do responsável"),
    v("valor", "Valor da mensalidade", "money", true, "pagamento"),
    v("forma_pagamento", "Forma de pagamento", "text", true, "pagamento"),
    v("prazo", "Prazo/duração do curso", "text", true, "datas"),
    v("observacoes", "Observações", "longtext", false, "objeto"),
  ],
  body: `CURSO: {{curso}}

CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS

CONTRATADA: {{empresa_nome}}, CNPJ {{empresa_cnpj}}, com sede em {{empresa_endereco}}.

CONTRATANTE: {{nome_cliente}}, CPF {{cpf_cnpj}}, residente em {{endereco}}.
WhatsApp: {{telefone}} · E-mail: {{email}}
Responsável legal (se aplicável): {{responsavel}}, CPF {{cpf_responsavel}}.

1. OBJETO
Prestação de serviços educacionais do curso {{curso}}, pelo prazo de {{prazo}}.

2. VALOR E PAGAMENTO
Mensalidade de {{valor}}, paga da seguinte forma: {{forma_pagamento}}.

3. OBRIGAÇÕES
A CONTRATADA ministra o curso conforme o plano pedagógico. O CONTRATANTE mantém os dados cadastrais atualizados e os pagamentos em dia.

4. CANCELAMENTO
O cancelamento deve ser comunicado formalmente à secretaria; valores vencidos continuam devidos.

Observações: {{observacoes}}

{{empresa_cidade_uf}}, {{data}}.

CONTRATANTE: ______________________________

CONTRATADA: ______________________________`,
  header: header("Contrato n.º"),
};

const fermataForm: DocumentSeed = {
  kind: "STUDENT_FORM",
  name: "Ficha do Aluno — Ficha de Matrícula",
  description: "Ficha de matrícula da escola de música, em uma página.",
  variables: [
    cliente("nome_cliente", "Nome completo do aluno", true),
    cliente("cpf_cnpj", "CPF"),
    aluno("data_nascimento", "Data de nascimento", false, "date"),
    cliente("email", "E-mail"),
    cliente("telefone", "Telefone/WhatsApp"),
    aluno("cep", "CEP"),
    aluno("cidade", "Cidade"),
    aluno("uf", "UF"),
    cliente("endereco", "Endereço", false, "longtext"),
    aluno("numero_apto", "Número/complemento"),
    aluno("responsavel", "Responsável legal/contato de emergência"),
    aluno("telefone_responsavel", "Telefone do responsável"),
    v("professor_nome", "Professor/instrutor", "text", false, "objeto"),
    v("professor_formacao", "Formação do professor", "text", false, "objeto"),
    v("curso", "Curso/instrumento", "text", true, "objeto"),
    v("modalidade", "Modalidade/nível", "text", false, "objeto"),
    v("data_inicio", "Data de início", "date", false, "datas"),
    v("horario", "Dia/horário/duração", "text", false, "datas"),
    v("valor", "Mensalidade", "money", false, "pagamento"),
    v("dia_vencimento", "Dia de vencimento", "text", false, "pagamento"),
    v("forma_pagamento", "Forma de pagamento", "text", false, "pagamento"),
    v("observacoes", "Observações pedagógicas", "longtext", false, "objeto"),
  ],
  body: `FICHA DE MATRÍCULA

ALUNO
Nome: {{nome_cliente}} · CPF: {{cpf_cnpj}} · Nascimento: {{data_nascimento}}
E-mail: {{email}} · WhatsApp: {{telefone}}
CEP: {{cep}} · Cidade: {{cidade}}/{{uf}}
Endereço: {{endereco}} · Número/complemento: {{numero_apto}}
Responsável/emergência: {{responsavel}} · Telefone: {{telefone_responsavel}}

PROFESSOR/INSTRUTOR
Nome: {{professor_nome}} · Formação: {{professor_formacao}}

MATRÍCULA
Curso/instrumento: {{curso}} · Modalidade/nível: {{modalidade}}
Início: {{data_inicio}} · Dia/horário/duração: {{horario}}
Mensalidade: {{valor}} · Vencimento: dia {{dia_vencimento}} · Pagamento: {{forma_pagamento}}

OBSERVAÇÕES
{{observacoes}}

Aluno/responsável: ______________________________  Data: {{data}}
Professor/escola: ______________________________`,
  header: header("Ficha n.º"),
};

const fermataContract: DocumentSeed = {
  kind: "CONTRACT",
  name: "Contrato de prestação de serviços educacionais musicais",
  description: "Contrato padrão da escola de música (modalidades, valores e cláusulas).",
  variables: [
    v("professor_nome", "Professor responsável", "text", false, "empresa"),
    v("professor_cpf", "CPF do professor", "text", false, "empresa"),
    v("professor_formacao", "Formação do professor", "longtext", false, "empresa"),
    cliente("nome_cliente", "Nome completo do aluno", true),
    cliente("cpf_cnpj", "CPF do aluno", true),
    aluno("data_nascimento", "Data de nascimento", false, "date"),
    cliente("endereco", "Endereço completo", false, "longtext"),
    cliente("telefone", "Telefone/WhatsApp"),
    cliente("email", "E-mail"),
    aluno("responsavel", "Responsável legal (se menor)"),
    aluno("cpf_responsavel", "CPF do responsável"),
    v("modalidade", "Modalidade escolhida", "text", true, "objeto"),
    v("curso", "Instrumento ou atividade específica", "text", false, "objeto"),
    v("faixa_etaria", "Faixa etária do aluno", "text", false, "objeto"),
    v("valor", "Valor da mensalidade ou hora", "money", true, "pagamento"),
    v("taxa_matricula", "Taxa de matrícula", "money", false, "pagamento"),
    v("valor_inscricao", "Valor total pago na inscrição", "money", false, "pagamento"),
    v("dia_vencimento", "Dia de vencimento mensal", "text", false, "pagamento"),
  ],
  body: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS MUSICAIS

1. IDENTIFICAÇÃO DA CONTRATADA
Empresa: {{empresa_nome}}
CNPJ: {{empresa_cnpj}}
Endereço: {{empresa_endereco}}
Professor responsável: {{professor_nome}}
CPF: {{professor_cpf}}
Formação: {{professor_formacao}}

2. IDENTIFICAÇÃO DO CONTRATANTE (ALUNO)
Nome completo: {{nome_cliente}}
CPF: {{cpf_cnpj}}
Data de nascimento: {{data_nascimento}}
Endereço completo: {{endereco}}
Telefone/WhatsApp: {{telefone}}
E-mail: {{email}}
Responsável legal (se menor de idade): {{responsavel}}
CPF do responsável: {{cpf_responsavel}}

3. MODALIDADE DE ENSINO CONTRATADA
A escola oferece educação musical, formação instrumental, desenvolvimento vocal, musicalização e musicoterapia.
A) INSTRUMENTOS MUSICAIS – R$ 380,00 mensais (cordas, teclas, percussão e sopro)
B) AULAS DE CANTO – R$ 380,00 mensais
C) MUSICOTERAPIA – R$ 900,00 mensais
D) MUSICALIZAÇÃO INFANTIL – R$ 430,00 mensais
E) MENTORIA, WORKSHOPS E OFICINAS MUSICAIS – R$ 700,00 por hora
Modalidade escolhida: {{modalidade}}
Instrumento ou atividade específica: {{curso}}
Faixa etária do aluno (quando aplicável): {{faixa_etaria}}

4. VALORES E CONDIÇÕES FINANCEIRAS
Instrumentos musicais: R$ 380,00/mês · Aulas de canto: R$ 380,00/mês · Musicoterapia: R$ 900,00/mês · Musicalização infantil: R$ 430,00/mês · Mentoria, workshops e oficinas: R$ 700,00/hora.
Modalidade contratada: {{modalidade}}
Valor da mensalidade ou hora: {{valor}}
Taxa de matrícula: {{taxa_matricula}}
Valor total pago na inscrição: {{valor_inscricao}}
Dia de vencimento mensal: {{dia_vencimento}}
O pagamento deverá ser realizado no ato da inscrição, contemplando a primeira mensalidade e a taxa de matrícula, quando aplicável. As demais mensalidades deverão ser pagas nas datas estabelecidas entre as partes. Para mentoria, workshops e oficinas, o valor será calculado conforme a quantidade de horas contratadas.

5. PRAZO E DURAÇÃO DOS SERVIÇOS
Para os cursos regulares de instrumentos musicais, canto e musicalização infantil, o período de contratação será de 06 (seis) meses, com aulas individuais, uma vez por semana, de 50 a 60 minutos. Para Musicoterapia, frequência, duração e planejamento seguem o plano acordado. Para mentoria, workshops e oficinas, a duração é definida pelas horas contratadas.

6. METODOLOGIA E DESENVOLVIMENTO PEDAGÓGICO
O ensino musical integra teoria e prática: fundamentos da música, leitura de partituras, cifras e tablaturas quando aplicável, técnica instrumental, acordes e escalas, percepção auditiva, interpretação e repertório. O planejamento é adaptado ao nível, objetivos e evolução do aluno.

7. FALTAS E REPOSIÇÕES
O aluno deve comunicar ausência com antecedência mínima de 24 horas para ter direito à reposição; ausências sem aviso não dão direito à reposição, salvo situações excepcionais justificadas e aceitas pela CONTRATADA. Com atestado médico, há direito à reposição. Se o professor não puder ministrar a aula, a CONTRATADA garante a reposição. Reposições seguem a disponibilidade de horários.

8. OBRIGAÇÕES DO ALUNO
Comparecer pontualmente, respeitar o professor e as normas da instituição, pagar nas datas acordadas, comunicar ausências com 24 horas, apresentar atestado quando necessário, zelar por instrumentos e materiais, dedicar-se às atividades, manter dados cadastrais atualizados e cumprir orientações pedagógicas e organizacionais.

9. OBRIGAÇÕES DO PROFESSOR E DA CONTRATADA
Ministrar os serviços conforme a modalidade contratada, respeitar nível e ritmo do aluno, proporcionar ambiente adequado, oferecer orientação técnica, teórica e prática, cumprir horários, repor aulas cuja ausência seja do professor, manter postura ética e profissional e informar alterações de horário.

10. ATRASOS E INADIMPLÊNCIA
Em atraso: multa moratória de 2% e juros de mora de 5% ao mês, proporcionais aos dias de atraso, observada a legislação aplicável. Atraso de até duas mensalidades sem regularização poderá resultar em suspensão e cancelamento da inscrição e das aulas, mediante comunicação. O cancelamento não elimina a obrigação de quitar valores vencidos e encargos legais.

11. CANCELAMENTO E RESCISÃO CONTRATUAL
Qualquer das partes pode rescindir mediante comunicação formal. A desistência do aluno deve ser comunicada previamente. A rescisão não isenta pagamentos vencidos e obrigações financeiras legalmente devidas. Valores antecipados por serviços não prestados seguem a legislação aplicável.

12. DISPOSIÇÕES GERAIS
O CONTRATANTE declara estar ciente de que o aprendizado musical é processo contínuo, que exige dedicação, prática e regularidade. Alterações nas condições devem ser acordadas entre as partes.

13. ACEITAÇÃO E ASSINATURAS
As partes declaram que leram, compreenderam e concordam com as condições deste instrumento, que pode ser assinado física ou digitalmente.
Local: {{empresa_cidade_uf}} · Data: {{data}}

CONTRATADA – {{empresa_nome}}
Representante: {{professor_nome}} · CPF: {{professor_cpf}}
Assinatura: ______________________________

CONTRATANTE – ALUNO OU RESPONSÁVEL
Nome: {{nome_cliente}} · CPF: {{cpf_cnpj}}
Assinatura: ______________________________`,
  header: header("Contrato n.º"),
};

const genericContract: DocumentSeed = {
  kind: "CONTRACT",
  name: "Contrato de prestação de serviços",
  description: "Modelo inicial de contrato simples com cláusulas essenciais.",
  variables: [
    cliente("nome_cliente", "Nome do cliente", true),
    cliente("cpf_cnpj", "CPF/CNPJ", true),
    cliente("endereco", "Endereço", false, "longtext"),
    v("objetivo", "Objeto do contrato", "longtext", true, "objeto"),
    v("escopo", "Escopo/entregas", "longtext", true, "objeto", "catalogo"),
    v("valor", "Valor", "money", true, "pagamento", "catalogo"),
    v("forma_pagamento", "Forma de pagamento", "text", true, "pagamento"),
    v("prazo", "Vigência", "text", true, "datas"),
  ],
  body: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATANTE: {{nome_cliente}}, CPF/CNPJ {{cpf_cnpj}}, com sede/residência em {{endereco}}.
CONTRATADA: {{empresa_nome}}, CNPJ {{empresa_cnpj}}, com sede em {{empresa_endereco}}.

1. OBJETO
{{objetivo}}

2. ESCOPO E ENTREGAS
{{escopo}}

3. VIGÊNCIA
Este contrato vigora pelo prazo de {{prazo}}, a partir da assinatura.

4. VALOR E PAGAMENTO
O valor acordado é de {{valor}}, pago da seguinte forma: {{forma_pagamento}}.

5. OBRIGAÇÕES DAS PARTES
A CONTRATADA executa os serviços com diligência. A CONTRATANTE fornece as informações e acessos necessários.

6. RESCISÃO
Qualquer das partes pode rescindir mediante aviso prévio de 15 dias, quitadas as obrigações proporcionais.

{{empresa_cidade_uf}}, {{data}}.

CONTRATANTE: ______________________________

CONTRATADA: ______________________________`,
  header: header("Contrato n.º"),
};

const workOrder: DocumentSeed = {
  kind: "WORK_ORDER",
  name: "Ordem de serviço",
  description: "OS para execução em campo ou na empresa.",
  variables: [
    cliente("nome_cliente", "Nome do cliente", true),
    cliente("telefone", "Telefone"),
    cliente("endereco", "Endereço de execução", false, "longtext"),
    v("objetivo", "Problema/solicitação", "text", true, "objeto"),
    v("escopo", "Serviços a executar", "longtext", true, "objeto", "catalogo"),
    v("prazo", "Data/hora agendada", "text", true, "datas"),
    v("observacoes", "Observações", "longtext", false, "objeto"),
  ],
  body: `ORDEM DE SERVIÇO N.º {{documento}}

Cliente: {{nome_cliente}}
Telefone: {{telefone}}
Local: {{endereco}}

PROBLEMA / SOLICITAÇÃO
{{objetivo}}

SERVIÇOS A EXECUTAR
{{escopo}}

AGENDAMENTO
{{prazo}}

OBSERVAÇÕES
{{observacoes}}

Cliente: ________________________

Responsável: ________________________`,
  header: header("OS n.º"),
};

const clientForm: DocumentSeed = {
  kind: "CLIENT_FORM",
  name: "Ficha de Clientes",
  description: "Cadastro completo do cliente para atendimento e contratos.",
  variables: [
    cliente("nome_cliente", "Nome completo/razão social", true),
    cliente("cpf_cnpj", "CPF/CNPJ"),
    cliente("empresa", "Empresa"),
    cliente("telefone", "Telefone/WhatsApp"),
    cliente("email", "E-mail"),
    cliente("endereco", "Endereço", false, "longtext"),
    aluno("cep", "CEP"),
    aluno("cidade", "Cidade"),
    aluno("uf", "UF"),
    aluno("responsavel", "Responsável/contato"),
    v("observacoes", "Observações", "longtext", false, "objeto"),
  ],
  body: `FICHA DE CLIENTE

Nome/razão social: {{nome_cliente}}
CPF/CNPJ: {{cpf_cnpj}} · Empresa: {{empresa}}
Telefone/WhatsApp: {{telefone}} · E-mail: {{email}}
Endereço: {{endereco}}
CEP: {{cep}} · Cidade: {{cidade}}/{{uf}}
Responsável/contato: {{responsavel}}

Observações: {{observacoes}}

Data: {{data}} · Assinatura: ______________________________`,
  header: header("Ficha n.º"),
};

const certificate: DocumentSeed = {
  kind: "CERTIFICATE",
  name: "Certificado — texto variável para impressão em lote",
  description: "Modelo editável do texto variável do certificado (aluno, curso, período e carga horária) para imprimir sobre o papel pré-impresso calibrado.",
  variables: [
    cliente("nome_cliente", "Nome do aluno", true),
    v("curso", "Curso", "text", true, "objeto"),
    v("periodo", "Período", "text", false, "datas"),
    v("carga_horaria", "Carga horária", "text", false, "objeto"),
  ],
  body: `CERTIFICADO

Certificamos que {{nome_cliente}} concluiu o curso {{curso}}, realizado no período de {{periodo}}, com carga horária de {{carga_horaria}}.

{{empresa_cidade_uf}}, {{data}}.

{{empresa_nome}}
______________________________`,
  header: { ...header("Certificado n.º"), showNumber: false },
};

const ejaApproval: DocumentSeed = {
  kind: "EJA_APPROVAL",
  name: "EJA — Aprovação de documentos",
  description: "Modelo editável de aprovação EJA: informe nome e curso (Ensino Médio ou Completo). Arte final pode ser substituída no editor sem perder as variáveis.",
  variables: [
    cliente("nome_cliente", "Nome do aluno", true),
    v("curso_eja", "Curso EJA (Ensino Médio ou Completo)", "text", true, "objeto"),
  ],
  body: `APROVAÇÃO DE DOCUMENTOS — EJA

{{nome_cliente}}, seus documentos foram aprovados para o curso {{curso_eja}}.

Você já pode efetuar o pagamento para concluir sua matrícula.

{{empresa_nome}}
{{empresa_contatos}}`,
  header: { ...header("Aprovação n.º"), showNumber: false },
};

export function documentSeedsForSegment(segmentId: string): DocumentSeed[] {
  if (segmentId === "school") {
    return [
      faeterForm,
      schoolContract,
      receipt(true),
      catalog("COURSE_CATALOG", "Catálogo de Cursos", "Cursos da escola com valores do catálogo real."),
      catalog("COURSE_CATALOG", "Cursos Teológicos", "Cursos teológicos com valores do catálogo real."),
      quote(true),
      certificate,
      ejaApproval,
      clientForm,
      catalog("PRODUCT_CATALOG", "Catálogo de Produtos", "Produtos e serviços com preços do catálogo real."),
      workOrder,
    ];
  }
  if (segmentId === "music-school") {
    return [
      fermataForm,
      fermataContract,
      receipt(true),
      catalog("COURSE_CATALOG", "Catálogo de Cursos", "Modalidades e cursos com valores do catálogo real."),
      catalog("COURSE_CATALOG", "Cursos Soltos", "Cursos livres/oficinas com valores do catálogo real."),
      quote(true),
      clientForm,
      catalog("PRODUCT_CATALOG", "Catálogo de Produtos", "Produtos e serviços com preços do catálogo real."),
      workOrder,
    ];
  }
  return [
    clientForm,
    genericContract,
    receipt(false),
    quote(false),
    catalog("COURSE_CATALOG", "Catálogo de Cursos", "Cursos com valores do catálogo real."),
    catalog("PRODUCT_CATALOG", "Catálogo de Produtos", "Produtos e serviços com preços do catálogo real."),
    workOrder,
  ];
}
