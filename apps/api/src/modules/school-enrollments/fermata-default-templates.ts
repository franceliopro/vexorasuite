export const FERMATA_COMPANY_DEFAULTS = {
  companyName: "Fermata Music",
  companyLegalName: "FERMATA MUSIC – Escola de Música",
  cnpj: "46.249.206/0001-50",
  phone: "(66) 92001-4560",
  address: "Rua Dom Pedro II, nº 1287, Centro, Rondonópolis – MT, CEP 78720-102",
  teacherName: "Mateus Lima",
  teacherFormation: "Licenciatura em Música, pós-graduação em Música Clássica, especialização em Piano Clássico e atuação em Musicoterapia.",
  teacherCpf: "072.941.872-31",
} as const;

export const FERMATA_CONTRACT_TEMPLATE = `FERMATA MUSIC
ESCOLA DE MÚSICA

CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS MUSICAIS

1. IDENTIFICAÇÃO DA CONTRATADA
Empresa: {{empresa_nome}}
CNPJ: {{empresa_cnpj}}
Telefone: {{empresa_telefone}}
Endereço: {{empresa_endereco}}
Professor responsável: {{professor_nome}}
CPF: {{professor_cpf}}
Formação: {{professor_formacao}}

2. IDENTIFICAÇÃO DO CONTRATANTE (ALUNO)
Nome completo: {{nome_aluno}}
CPF: {{cpf_aluno}}
Data de nascimento: {{data_nascimento}}
Endereço completo: {{endereco}}
Telefone/WhatsApp: {{telefone_aluno}}
E-mail: {{email_aluno}}
Responsável legal (se menor de idade): {{responsavel}}
CPF do responsável: {{cpf_responsavel}}

3. MODALIDADE DE ENSINO CONTRATADA
Modalidade escolhida: {{modalidade}}
Instrumento ou atividade específica: {{instrumento}}
Faixa etária do aluno (quando aplicável): {{faixa_etaria}}

4. VALORES E CONDIÇÕES FINANCEIRAS
Modalidade contratada: {{modalidade}}
Valor da mensalidade ou hora: {{valor_mensalidade}}
Taxa de matrícula: {{taxa_matricula}}
Valor total pago na inscrição: {{valor_inscricao}}
Dia de vencimento mensal: {{dia_vencimento}}
Forma de pagamento: {{forma_pagamento}}

5. PRAZO E DURAÇÃO DOS SERVIÇOS
Período contratual: {{periodo_contratual}}
Dia da semana: {{dia_semana}}
Horário: {{horario}}
Duração da aula: {{duracao_aula}}
Data de início: {{data_inicio}}

6. METODOLOGIA E DESENVOLVIMENTO PEDAGÓGICO
O ensino musical será estruturado de acordo com a modalidade escolhida, integrando teoria e prática, conforme o nível de conhecimento, objetivos e evolução do aluno.

7. FALTAS E REPOSIÇÕES
O aluno deverá comunicar ausência com antecedência mínima de 24 horas para ter direito à reposição. Ausências sem aviso prévio não dão direito à reposição, salvo situações excepcionais justificadas e aceitas pela CONTRATADA. Mediante apresentação de atestado médico, o aluno terá direito à reposição. Caso o professor não possa ministrar a aula, a CONTRATADA garantirá a reposição correspondente.

8. OBRIGAÇÕES DO ALUNO
Comparecer pontualmente, respeitar normas da instituição, realizar pagamentos nas datas acordadas, comunicar ausências com antecedência mínima de 24 horas, zelar por materiais/equipamentos e manter dados cadastrais atualizados.

9. OBRIGAÇÕES DO PROFESSOR E DA CONTRATADA
Ministrar os serviços conforme a modalidade contratada, respeitar o ritmo de aprendizagem, cumprir horários acordados, disponibilizar reposição quando a ausência for de responsabilidade do professor e manter postura ética e profissional.

10. ATRASOS E INADIMPLÊNCIA
Em caso de atraso no pagamento, serão aplicados multa moratória de 2% sobre o valor em atraso e juros de mora de 5% ao mês, calculados proporcionalmente aos dias de atraso, observada a legislação aplicável. O atraso correspondente a até duas mensalidades, sem regularização, poderá resultar na suspensão e cancelamento da inscrição e das aulas, mediante comunicação ao CONTRATANTE.

11. CANCELAMENTO E RESCISÃO CONTRATUAL
O contrato poderá ser rescindido por qualquer uma das partes mediante comunicação formal. A rescisão não isenta o CONTRATANTE dos pagamentos vencidos e obrigações financeiras legalmente devidas.

12. DISPOSIÇÕES GERAIS
O CONTRATANTE declara estar ciente de que o aprendizado musical é um processo contínuo. Qualquer alteração nas condições estabelecidas deverá ser acordada entre as partes.

13. ACEITAÇÃO E ASSINATURAS
Local: Rondonópolis – MT
Data: {{data_assinatura}}

CONTRATADA – {{empresa_nome}}
Representante: {{professor_nome}}
CPF: {{professor_cpf}}

CONTRATANTE – ALUNO OU RESPONSÁVEL
Nome: {{assinante_nome}}
CPF: {{assinante_cpf}}

Observações: {{observacoes}}
`;

export const FERMATA_STUDENT_FORM_TEMPLATE = `FICHA DE ALUNO – FERMATA MUSIC

Dados da Escola
Empresa: {{empresa_nome}}
CNPJ: {{empresa_cnpj}}
Telefone: {{empresa_telefone}}
Endereço: {{empresa_endereco}}

Dados do Aluno
Nome completo: {{nome_aluno}}
CPF: {{cpf_aluno}}
Data de nascimento: {{data_nascimento}}
Endereço: {{endereco}}
Telefone/WhatsApp: {{telefone_aluno}}
E-mail: {{email_aluno}}
Faixa etária: {{faixa_etaria}}

Responsável (quando aplicável)
Nome: {{responsavel}}
CPF: {{cpf_responsavel}}
Telefone: {{telefone_responsavel}}
E-mail: {{email_responsavel}}
Parentesco: {{parentesco_responsavel}}

Dados do Curso/Atendimento
Modalidade: {{modalidade}}
Curso/Instrumento/Atividade: {{curso}}
Nível: {{nivel}}
Professor responsável: {{professor_nome}}
Dia da semana: {{dia_semana}}
Horário: {{horario}}
Duração da aula: {{duracao_aula}}
Período contratual: {{periodo_contratual}}
Data de início: {{data_inicio}}
Valor da mensalidade/hora: {{valor_mensalidade}}
Taxa de matrícula: {{taxa_matricula}}
Valor total pago na inscrição: {{valor_inscricao}}
Dia de vencimento: {{dia_vencimento}}
Forma de pagamento: {{forma_pagamento}}

Observações
{{observacoes}}
`;
