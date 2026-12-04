// Formatos das respostas HTTP dos serviços, conforme docs/contratos.md.

export type Perfil = 'administrador' | 'gerente' | 'recepcionista' | 'profissional' | 'paciente';

/** Ações da matriz de acesso (docs/matriz-acesso.md). Conferidas contra o código dos serviços em teste. */
export const ACOES = [
  'consulta.ver', 'consulta.agendar', 'consulta.remarcar', 'consulta.cancelar', 'consulta.confirmar',
  'consulta.registrarChegada', 'consulta.registrarAtendimento', 'agenda.verHorarios', 'filaEspera.gerenciar', 'paciente.ver', 'paciente.editarContato',
  'paciente.registrarAutorizacao', 'paciente.abrirContaPortal', 'lembrete.ver', 'lembrete.resolver',
  'profissional.ver', 'profissional.gerenciar', 'profissional.definirDisponibilidade', 'indicadores.ver',
  'funcionario.gerenciar', 'funcionario.ajustarPermissoes', 'integracao.verEventos', 'integracao.reprocessarErros', 'conta.gerenciarPropria',
] as const;
export type Acao = (typeof ACOES)[number];
/** Equipe: registros de toda a clínica. Próprios: só os ligados ao funcionário. */
export type Alcance = 'equipe' | 'proprios';
export type Permissoes = Partial<Record<Acao, Alcance>>;

export interface Usuario {
  id: string;
  nome: string;
  perfil: Perfil;
  profissionalId: string | null;
}

/** Usuário da sessão: o login traz o que a matriz permite. `null` para o paciente (portal). */
export interface UsuarioSessao extends Usuario {
  permissoes: Permissoes | null;
}

export interface UsuarioListado extends Usuario {
  email: string;
  ativo: boolean;
}

// ---------- permissões individuais (Equipe e acessos) ----------

/** Ajuste individual sobre o modelo do perfil: conceder com um alcance, ou revogar. */
export type Ajuste = Alcance | 'negado';
/** De onde vem a permissão efetiva da conta. */
export type OrigemPermissao = 'modelo' | 'concedida' | 'revogada' | 'ajustada';

export interface PermissaoDaConta {
  acao: Acao;
  descricao: string;
  /** O que o modelo do perfil dá. */
  padrao: Alcance | null;
  ajuste: Ajuste | null;
  /** O que vale de fato, com o ajuste aplicado. */
  efetiva: Alcance | null;
  origem: OrigemPermissao;
  aceitaProprios: boolean;
  /** Quem está vendo pode ajustar esta ação; senão, `motivo` diz por quê. */
  editavel: boolean;
  motivo?: string;
}

export interface PermissoesDaConta {
  usuario: { id: string; nome: string; perfil: Perfil };
  modelo: string;
  acoes: PermissaoDaConta[];
}

/** Ações que o administrador liberou para o gerente delegar, entre as candidatas. */
export interface Delegaveis {
  acoes: Acao[];
  candidatas: { acao: Acao; descricao: string }[];
}

export type TipoAuditoriaAcesso =
  | 'conta_criada' | 'conta_migrada' | 'perfil_alterado' | 'vinculo_alterado' | 'conta_ativada' | 'conta_desativada'
  | 'permissao_concedida' | 'permissao_revogada' | 'permissao_ajustada' | 'permissao_restaurada' | 'delegaveis_alterados';

/** Uma linha da trilha: quem mudou o acesso, quando e o que mudou. */
export interface EntradaAuditoriaAcesso {
  id: string;
  ocorridoEm: string;
  autorId: string | null;
  autorNome: string;
  usuarioId: string | null;
  usuarioNome: string | null;
  tipo: TipoAuditoriaAcesso;
  acao: Acao | null;
  antes: string | null;
  depois: string | null;
}

export interface Profissional {
  id: string;
  nome: string;
  especialidade: string;
  ativo: boolean;
  duracaoConsultaMinutos: number;
}

export interface IntervaloDisponibilidade {
  /** 0 = domingo … 6 = sábado. */
  diaSemana: number;
  /** HH:MM, horário da clínica (America/Recife). */
  inicio: string;
  fim: string;
}

export interface Disponibilidade {
  profissionalId: string;
  duracaoConsultaMinutos: number;
  intervalos: IntervaloDisponibilidade[];
}

// ---------- Portal do paciente ----------

/** O que GET /profissionais devolve para o perfil paciente: sem `ativo` (só os ativos aparecem). */
export interface ProfissionalPortal {
  id: string;
  nome: string;
  especialidade: string;
  duracaoConsultaMinutos: number;
}

export interface HorariosDisponiveis {
  profissionalId: string;
  profissional: string;
  especialidade: string;
  duracaoConsultaMinutos: number;
  /** ISO 8601 com fuso, um por horário livre. */
  horarios: string[];
}

/** Consulta como o paciente a vê: sem CPF nem dados de outro paciente. */
export interface ConsultaPaciente {
  id: string;
  profissional: string;
  profissionalId: string;
  especialidade: string;
  inicio: string;
  duracaoMinutos: number;
  status: StatusConsulta;
  confirmadaEm: string | null;
  podeConfirmar: boolean;
}

// ---------- Agendamento ----------

export type StatusConsulta = 'agendada' | 'confirmada' | 'concluida' | 'falta' | 'cancelada';

export interface Consulta {
  id: string;
  idPaciente: string | null;
  vinculoPacientePendente: boolean;
  pacienteNome: string;
  pacienteCpf: string;
  pacienteTelefone: string;
  profissional: string;
  profissionalId: string;
  especialidade: string;
  /** ISO 8601 com fuso. */
  inicio: string;
  duracaoMinutos: number;
  status: StatusConsulta;
  /** US-31: check-in na recepção (ISO), ou null se o paciente ainda não chegou. */
  chegadaEm?: string | null;
}

/** US-31: pedido na fila de espera. */
export interface PedidoEspera {
  id: string;
  idPaciente: string | null;
  pacienteNome: string;
  pacienteCpf: string;
  pacienteTelefone: string;
  especialidade: string;
  /** null = qualquer profissional da especialidade. */
  profissionalId: string | null;
  /** AAAA-MM-DD, inclusive. */
  desde: string;
  ate: string;
  observacao: string | null;
  criadoEm: string;
}

export interface DadosPedidoEspera {
  idPaciente?: string;
  nome: string;
  cpf: string;
  telefone: string;
  especialidade: string;
  profissionalId?: string;
  desde: string;
  ate: string;
  observacao?: string;
}

export type EstadoHorario = 'livre' | 'ocupado' | 'bloqueado';

/** Um horário da grade do profissional (GET /consultas/grade). */
export interface HorarioDaGrade {
  inicio: string;
  fim: string;
  estado: EstadoHorario;
  /** Só em `ocupado`: as consultas que tocam o horário. */
  consultas?: string[];
  /** Só em `bloqueado`: já começou ou o profissional está inativo. */
  motivo?: 'passado' | 'inativo';
}

export interface GradeDoProfissional {
  profissionalId: string;
  profissional: string;
  especialidade: string;
  ativo: boolean;
  duracaoConsultaMinutos: number;
  dias: {
    data: string;
    /** Intervalos de disponibilidade do dia (HH:MM); vazio = sem atendimento. */
    faixas: { inicio: string; fim: string }[];
    horarios: HorarioDaGrade[];
    totais: Record<EstadoHorario, number>;
  }[];
}

export interface GradeAgenda {
  data: string;
  dias: number;
  geradoEm: string;
  profissionais: GradeDoProfissional[];
}

export interface DadosNovaConsulta {
  idPaciente?: string;
  nome: string;
  cpf: string;
  telefone: string;
  profissional: string;
  especialidade: string;
  inicio: string;
  /** US-31: a consulta atende a este pedido da fila de espera. */
  idPedidoEspera?: string;
}

/** Linha da outbox (GET /eventos): sem CPF nem telefone. */
export interface EventoPublicado {
  id: string;
  idEvento: string;
  tipo: string;
  duplicado: boolean;
  criadoEm: string;
  publicadoEm: string | null;
  idConsulta: string;
  pacienteNome: string;
  inicio: string;
}

// ---------- Cadastro ----------

export type Canal = 'whatsapp' | 'sms' | 'email';
export type OrigemAutorizacao = 'presencial' | 'telefone' | 'formulario';

export interface Paciente {
  id: string;
  cpf: string;
  nome: string;
  telefone: string;
  email: string | null;
  revisao: number;
}

export interface Autorizacao {
  canal: Canal;
  /** `sem_registro` não é autorização. */
  situacao: 'autorizado' | 'revogado' | 'sem_registro';
  origem: OrigemAutorizacao | null;
  registradoEm: string | null;
  versao: number;
}

export interface PacienteDetalhado extends Paciente {
  nascimento: string | null;
  convenio: string | null;
  canalPreferido: Canal | null;
  autorizacoes: Autorizacao[];
}

export interface PaginaPacientes {
  pacientes: Paciente[];
  total: number;
  totalFiltrado: number;
  pagina: number;
  tamanhoPagina: number;
}

export type EdicaoPaciente = Pick<PacienteDetalhado, 'telefone' | 'email' | 'nascimento' | 'convenio' | 'canalPreferido' | 'revisao'>;

// ---------- Notificação ----------

export type StatusLembrete =
  | 'programado' | 'enviando' | 'simulado' | 'aceito_provedor' | 'entregue' | 'devolvido'
  | 'falhou' | 'bloqueado' | 'incerto' | 'cancelado' | 'enviado';

export type ModoEnvio = 'simulado' | 'real';
export type CanalEnvio = 'log' | 'whatsapp' | 'email';

export interface Lembrete {
  id: string;
  idConsulta: string;
  status: StatusLembrete;
  /** Início da consulta que a Notificação conhece; difere da agenda enquanto a remarcação não chega. */
  inicioConsulta?: string;
  enviarEm: string;
  antecedenciaMinutos: number | null;
  enviadoEm: string | null;
  entregueEm?: string | null;
  devolvidoEm?: string | null;
  modoEnvio: ModoEnvio | null;
  canalEnvio: CanalEnvio | null;
  idExterno: string | null;
  tentativas: number;
  motivoFalha: string | null;
}

/** Item de GET /lembretes/painel: sem CPF e sem telefone. */
export interface LembreteNoPainel {
  id: string;
  idConsulta: string;
  pacienteNome: string;
  profissional: string;
  especialidade: string;
  inicioConsulta: string;
  enviarEm: string;
  antecedenciaMinutos: number | null;
  status: StatusLembrete;
  tentativas: number;
  motivoFalha: string | null;
  enviadoEm: string | null;
  entregueEm?: string | null;
  devolvidoEm?: string | null;
  modoEnvio: ModoEnvio | null;
  canalEnvio: CanalEnvio | null;
  idExterno: string | null;
  incertoResolvidoEm: string | null;
  consultaCanceladaEm?: string | null;
  atualizadoEm: string;
}

export interface PaginaLembretes {
  itens: LembreteNoPainel[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
  contagem: Partial<Record<StatusLembrete, number>>;
}

export type ResultadoTentativa = 'em_andamento' | 'simulado' | 'aceito_provedor' | 'falhou' | 'indeterminado';

export interface Tentativa {
  id: string;
  numero: number;
  idEventoConsulta: string | null;
  canal: CanalEnvio;
  modo: ModoEnvio;
  resultado: ResultadoTentativa;
  idExterno: string | null;
  motivo: string | null;
  iniciadaEm: string;
  concluidaEm: string | null;
}

export interface Resolucao {
  id: string;
  acao: 'reenviar' | 'manter_sem_reenvio';
  solicitante: string;
  registradaEm: string;
}

export interface Trilha {
  lembrete: {
    id: string;
    idConsulta: string;
    status: StatusLembrete;
    enviarEm: string;
    enviadoEm: string | null;
    entregueEm?: string | null;
    devolvidoEm?: string | null;
    tentativas: number;
    motivoFalha: string | null;
    modoEnvio: ModoEnvio | null;
    canalEnvio: CanalEnvio | null;
    idExterno: string | null;
    inicioConsulta: string;
    idEventoConsulta: string | null;
    incertoResolvidoEm: string | null;
    consultaCanceladaEm?: string | null;
  };
  tentativas: Tentativa[];
  atividades: { id: string; acao: string; descricao: string; idEvento: string | null; ocorridoEm: string }[];
  resolucoes: Resolucao[];
}

export interface ConfiguracaoEnvio {
  modo: ModoEnvio;
  canal: CanalEnvio;
  envioAutomaticoHabilitado: boolean;
  motivo: string;
  destinosPermitidos: number | 'todos' | null;
  antecedenciaMinutos: number;
  modoAntecedencia: 'normal' | 'demonstracao';
  maxTentativas: number;
}

export interface Atividade {
  id: string;
  acao: string;
  descricao: string;
  idEvento: string | null;
  idConsulta: string | null;
  ocorridoEm: string;
}

export interface EstadoConsumo {
  consumindo: boolean;
  naFila: number;
}

export interface ErroNaFila {
  idEvento: string | null;
  tipo: string | null;
  motivo: string;
  tentativas: number;
  reprocessavel: boolean;
  jaProcessado: boolean;
}

export interface Reprocessamento {
  id: string;
  idEvento: string;
  solicitante: string;
  resultado: string;
  solicitadoEm: string;
}

/** Relatórios operacionais (GET /indicadores/relatorio). Percentuais com uma casa; null sem base. */
export interface LinhaRelatorio {
  consultas: Record<StatusConsulta, number> & { total: number };
  horarios: { capacidade: number; ocupados: number };
  aFechar: number;
  taxas: { ocupacao: number | null; falta: number | null; cancelamento: number | null };
}
export interface RelatorioOperacional {
  periodo: { de: string; ate: string; fuso: string };
  geradoEm: string;
  total: LinhaRelatorio;
  porProfissional: (LinhaRelatorio & { profissionalId: string; profissional: string; especialidade: string; ativo: boolean })[];
  pendentesDeFechamento: { id: string; inicio: string; pacienteNome: string; profissionalId: string; profissional: string; status: StatusConsulta }[];
}
