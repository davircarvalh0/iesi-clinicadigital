import type { Identidade, Perfil } from './acesso';

/**
 * Matriz de acesso dos funcionários: para cada modelo e cada ação, se o funcionário pode executá-la
 * e sobre quais registros. É a fonte única das regras; a documentação está em docs/matriz-acesso.md.
 *
 * O paciente fica de fora: não é funcionário, e o portal (US-27) tem regras próprias e fixas.
 */

/** Modelos iniciais de acesso. Um modelo é o ponto de partida das permissões de um funcionário. */
export const MODELOS_ACESSO = ['administrador', 'gerente', 'recepcao', 'profissional'] as const;
export type ModeloAcesso = (typeof MODELOS_ACESSO)[number];

/**
 * Sobre quais registros a ação vale:
 * - `equipe`: todos os registros da clínica, de qualquer profissional ou funcionário;
 * - `proprios`: só os ligados ao próprio funcionário (veja {@link DONO_DOS_REGISTROS}).
 */
export const ALCANCES = ['equipe', 'proprios'] as const;
export type Alcance = (typeof ALCANCES)[number];

/** Catálogo de ações, com a descrição usada na documentação e nas telas. */
export const ACOES = {
  'consulta.ver': 'Ver a agenda e o detalhe das consultas',
  'consulta.agendar': 'Agendar consultas, inclusive encaixes fora da grade',
  'consulta.remarcar': 'Remarcar consultas',
  'consulta.cancelar': 'Cancelar consultas',
  'consulta.confirmar': 'Confirmar a presença do paciente',
  'consulta.registrarChegada': 'Registrar ou desfazer a chegada do paciente',
  'consulta.registrarAtendimento': 'Registrar a situação final da consulta (concluída ou falta)',
  'agenda.verHorarios': 'Ver os horários livres dos profissionais',
  'filaEspera.gerenciar': 'Consultar e gerenciar os pedidos da fila de espera',
  'paciente.ver': 'Ver o cadastro dos pacientes e suas autorizações de contato',
  'paciente.editarContato': 'Corrigir nome e contato do paciente',
  'paciente.registrarAutorizacao': 'Registrar autorização ou revogação de contato',
  'paciente.abrirContaPortal': 'Abrir a conta do paciente no portal',
  'lembrete.ver': 'Ver lembretes, trilha de envio, atividades e modo de envio',
  'lembrete.resolver': 'Resolver envio de lembrete com resultado incerto',
  'profissional.ver': 'Ver o cadastro e a disponibilidade dos profissionais',
  'profissional.gerenciar': 'Cadastrar, editar, ativar e desativar profissionais',
  'profissional.definirDisponibilidade': 'Definir a disponibilidade semanal dos profissionais',
  'indicadores.ver': 'Ver os indicadores da clínica',
  'funcionario.gerenciar': 'Criar, editar, ativar e desativar contas de funcionários e mudar seu acesso',
  'funcionario.ajustarPermissoes': 'Conceder, revogar ou restaurar permissões individuais de funcionários',
  'integracao.verEventos': 'Ver os eventos publicados pela agenda',
  'integracao.reprocessarErros': 'Inspecionar e reprocessar a fila de erros da integração',
  'conta.gerenciarPropria': 'Ver e editar os próprios dados, trocar a senha e sair',
} as const satisfies Record<string, string>;
export type Acao = keyof typeof ACOES;
export const LISTA_ACOES = Object.keys(ACOES) as Acao[];

/**
 * O que liga um registro a um funcionário, para o alcance `proprios`:
 * - `profissional`: o registro pertence ao profissional vinculado à conta (a consulta dele, o cadastro dele);
 * - `conta`: o registro é a própria conta do funcionário.
 * Ações sem dono (`null`) só fazem sentido com alcance `equipe`.
 */
export type Dono = 'profissional' | 'conta';
export const DONO_DOS_REGISTROS: Readonly<Record<Acao, Dono | null>> = {
  'consulta.ver': 'profissional',
  'consulta.agendar': 'profissional',
  'consulta.remarcar': 'profissional',
  'consulta.cancelar': 'profissional',
  'consulta.confirmar': 'profissional',
  'consulta.registrarChegada': 'profissional',
  'consulta.registrarAtendimento': 'profissional',
  'agenda.verHorarios': 'profissional',
  'filaEspera.gerenciar': null,
  'paciente.ver': null,
  'paciente.editarContato': null,
  'paciente.registrarAutorizacao': null,
  'paciente.abrirContaPortal': null,
  'lembrete.ver': null,
  'lembrete.resolver': null,
  'profissional.ver': 'profissional',
  'profissional.gerenciar': 'profissional',
  'profissional.definirDisponibilidade': 'profissional',
  'indicadores.ver': null,
  'funcionario.gerenciar': 'conta',
  'funcionario.ajustarPermissoes': 'conta',
  'integracao.verEventos': null,
  'integracao.reprocessarErros': null,
  'conta.gerenciarPropria': 'conta',
};

export type Permissoes = Readonly<Partial<Record<Acao, Alcance>>>;

/** Atendimento da clínica: agenda, pacientes e lembretes de toda a equipe. */
const ATENDIMENTO = {
  'consulta.ver': 'equipe',
  'consulta.agendar': 'equipe',
  'consulta.remarcar': 'equipe',
  'consulta.cancelar': 'equipe',
  'consulta.confirmar': 'equipe',
  'consulta.registrarChegada': 'equipe',
  'consulta.registrarAtendimento': 'equipe',
  'agenda.verHorarios': 'equipe',
  'filaEspera.gerenciar': 'equipe',
  'paciente.ver': 'equipe',
  'paciente.editarContato': 'equipe',
  'paciente.registrarAutorizacao': 'equipe',
  'paciente.abrirContaPortal': 'equipe',
  'lembrete.ver': 'equipe',
  'lembrete.resolver': 'equipe',
  'profissional.ver': 'equipe',
  'integracao.verEventos': 'equipe',
  'conta.gerenciarPropria': 'proprios',
} as const satisfies Permissoes;

/** Gestão da clínica: atendimento mais profissionais, disponibilidade, indicadores e ajustes delegados. */
const GESTAO = {
  ...ATENDIMENTO,
  'profissional.gerenciar': 'equipe',
  'profissional.definirDisponibilidade': 'equipe',
  'indicadores.ver': 'equipe',
  // O gerente só ajusta as ações que o administrador deixou delegar, em contas de recepção e de profissional.
  'funcionario.ajustarPermissoes': 'equipe',
} as const satisfies Permissoes;

/** Ação ausente de um modelo = o funcionário não pode executá-la. */
export const MATRIZ_ACESSO: Readonly<Record<ModeloAcesso, Permissoes>> = {
  /** Tudo, inclusive as contas e o acesso dos funcionários e a operação técnica da integração. */
  administrador: {
    ...GESTAO,
    'funcionario.gerenciar': 'equipe',
    'integracao.reprocessarErros': 'equipe',
  },
  /** Gestão da clínica, sem mexer no acesso dos funcionários nem na operação técnica. */
  gerente: GESTAO,
  /** Atendimento de toda a equipe; não altera profissionais nem vê indicadores. */
  recepcao: ATENDIMENTO,
  /** Só a própria agenda: vê as próprias consultas e registra se foram concluídas ou se houve falta. */
  profissional: {
    'consulta.ver': 'proprios',
    'consulta.registrarAtendimento': 'proprios',
    'profissional.ver': 'proprios',
    'conta.gerenciarPropria': 'proprios',
  },
};

// ---------- Permissões individuais: exceções ao modelo, por conta ----------

/** Ajuste de uma ação numa conta: conceder com um alcance, ou negar o que o modelo dá. */
export const AJUSTES = ['equipe', 'proprios', 'negado'] as const;
export type Ajuste = (typeof AJUSTES)[number];
/** Exceções de uma conta ao seu modelo. Ação ausente segue o modelo. */
export type Excecoes = Partial<Record<Acao, Ajuste>>;

/** Ações que nunca se ajustam por conta: gerir acessos fica com o administrador; a própria conta é de todos. */
export const ACOES_FIXAS: ReadonlySet<Acao> = new Set<Acao>(['funcionario.gerenciar', 'funcionario.ajustarPermissoes', 'conta.gerenciarPropria']);
/** Modelos sem exceções: o administrador já pode tudo, e tirar algo dele poderia deixar a clínica sem gestão. */
export const MODELOS_SEM_EXCECOES: ReadonlySet<ModeloAcesso> = new Set<ModeloAcesso>(['administrador']);

export const acaoAjustavel = (acao: Acao) => !ACOES_FIXAS.has(acao);
/** "Próprios" só existe em ações cujo registro tem dono. */
export const aceitaProprios = (acao: Acao) => DONO_DOS_REGISTROS[acao] !== null;

/** Motivo da recusa, ou `null` se as exceções valem para o modelo. */
export function motivoExcecoesInvalidas(modelo: ModeloAcesso, excecoes: Record<string, unknown>): string | null {
  const entradas = Object.entries(excecoes);
  if (entradas.length && MODELOS_SEM_EXCECOES.has(modelo)) return 'A conta de administrador não recebe permissões individuais.';
  for (const [acao, ajuste] of entradas) {
    if (!(acao in ACOES)) return `Ação desconhecida: ${acao}.`;
    if (!(AJUSTES as readonly unknown[]).includes(ajuste)) return `Ajuste inválido em ${acao}. Use equipe, proprios ou negado.`;
    if (!acaoAjustavel(acao as Acao)) return `A ação ${acao} não se ajusta por conta.`;
    if (ajuste === 'proprios' && !aceitaProprios(acao as Acao)) return `A ação ${acao} não tem registros "próprios"; use equipe ou negado.`;
  }
  return null;
}

/**
 * Exceções guardadas de uma conta, só as que valem para o modelo atual (ação conhecida e ajustável).
 * Uma linha que deixou de valer (ex.: ação retirada do catálogo) é ignorada, nunca amplia o acesso.
 */
export function excecoesValidasDe(modelo: ModeloAcesso, linhas: readonly { acao: string; ajuste: string }[]): Excecoes {
  if (MODELOS_SEM_EXCECOES.has(modelo)) return {};
  const resultado: Excecoes = {};
  for (const { acao, ajuste } of linhas) {
    if (motivoExcecoesInvalidas(modelo, { [acao]: ajuste }) === null) resultado[acao as Acao] = ajuste as Ajuste;
  }
  return resultado;
}

/** Tira as exceções que repetem o modelo: só fica o que muda algo. */
export function normalizarExcecoes(modelo: ModeloAcesso, excecoes: Excecoes): Excecoes {
  const resultado: Excecoes = {};
  for (const acao of LISTA_ACOES) {
    const ajuste = excecoes[acao];
    if (ajuste === undefined) continue;
    const padrao = alcanceDe(modelo, acao);
    if ((ajuste === 'negado' && padrao === null) || ajuste === padrao) continue;
    resultado[acao] = ajuste;
  }
  return resultado;
}

/** Modelo com as exceções da conta aplicadas. */
export function permissoesEfetivas(modelo: ModeloAcesso, excecoes: Excecoes = {}): Permissoes {
  const resultado: Partial<Record<Acao, Alcance>> = {};
  for (const acao of LISTA_ACOES) {
    const ajuste = excecoes[acao];
    const alcance = ajuste === undefined ? alcanceDe(modelo, acao) : ajuste === 'negado' ? null : ajuste;
    if (alcance) resultado[acao] = alcance;
  }
  return resultado;
}

// ---------- Quem ajusta as permissões de quem ----------

/**
 * Ações que o administrador pode deixar o gerente delegar: as ajustáveis que o próprio modelo de gerente tem
 * (ninguém delega o que não tem).
 */
export const CANDIDATAS_A_DELEGAVEIS: readonly Acao[] = acoesAjustaveisDo('gerente');
function acoesAjustaveisDo(modelo: ModeloAcesso): Acao[] {
  return (Object.keys(ACOES) as Acao[]).filter((acao) => !ACOES_FIXAS.has(acao) && MATRIZ_ACESSO[modelo][acao] !== undefined);
}

export function motivoDelegaveisInvalidas(acoes: readonly string[]): string | null {
  for (const acao of acoes) {
    if (!(CANDIDATAS_A_DELEGAVEIS as readonly string[]).includes(acao)) return `A ação ${acao} não pode ser delegada ao gerente.`;
  }
  return null;
}

/** Conta alvo de um ajuste. `modelo` é `null` para o paciente. */
export interface ContaAlvo { id: string; modelo: ModeloAcesso | null }

/** O ajuste não faz sentido para a conta e a ação (400), seja quem for que peça. `ajuste` ausente = restaurar. */
export function motivoAjusteInvalido(alvo: ContaAlvo, acao: Acao, ajuste: Ajuste | undefined): string | null {
  if (!alvo.modelo) return 'A conta de paciente não tem permissões de funcionário.';
  if (MODELOS_SEM_EXCECOES.has(alvo.modelo)) return 'A conta de administrador não recebe permissões individuais.';
  if (!acaoAjustavel(acao)) return `A ação ${acao} não se ajusta por conta.`;
  if (ajuste === 'proprios' && !aceitaProprios(acao)) return `A ação ${acao} não tem registros "próprios"; use equipe ou negado.`;
  return null;
}

/**
 * `autor` não pode fazer este ajuste (403). Quem gerencia funcionários ajusta qualquer conta que aceite
 * exceções; quem só tem `funcionario.ajustarPermissoes` (o gerente) ajusta apenas as ações delegáveis, que ele
 * mesmo tem e até o próprio alcance, em contas de recepção e de profissional. Ninguém ajusta a própria conta.
 */
export function motivoAjusteProibido(autor: Funcionario, alvo: ContaAlvo, acao: Acao, ajuste: Ajuste | undefined, delegaveis: ReadonlySet<Acao>): string | null {
  if (!alcanceDoFuncionario(autor, 'funcionario.ajustarPermissoes')) return 'Acesso restrito.';
  if (alvo.id === autor.id) return 'Ninguém ajusta as próprias permissões.';
  if (alcanceDoFuncionario(autor, 'funcionario.gerenciar') === 'equipe') return null;
  // Delegação: o gerente.
  if (alvo.modelo !== 'recepcao' && alvo.modelo !== 'profissional') return 'O gerente ajusta só contas de recepção e de profissional.';
  if (!delegaveis.has(acao)) return 'O administrador não liberou esta permissão para o gerente delegar.';
  const proprio = alcanceDoFuncionario(autor, acao);
  if (!proprio) return 'Só se delega o que se tem.';
  if (ajuste === 'equipe' && proprio !== 'equipe') return 'Só se delega até o próprio alcance.';
  return null;
}

/** Motivo da recusa (inválido ou proibido), ou `null` se o ajuste é aceito. */
export function motivoAjusteNegado(autor: Funcionario, alvo: ContaAlvo, acao: Acao, ajuste: Ajuste | undefined, delegaveis: ReadonlySet<Acao>): string | null {
  return motivoAjusteInvalido(alvo, acao, ajuste) ?? motivoAjusteProibido(autor, alvo, acao, ajuste, delegaveis);
}

/** Alcance da ação no modelo, ou `null` se o modelo não pode executá-la. */
export function alcanceDe(modelo: ModeloAcesso, acao: Acao): Alcance | null {
  return MATRIZ_ACESSO[modelo][acao] ?? null;
}

/** Modelo de cada perfil de funcionário. O paciente não tem modelo: o portal tem regras próprias. */
const MODELO_DO_PERFIL: Readonly<Record<Perfil, ModeloAcesso | null>> = {
  administrador: 'administrador',
  gerente: 'gerente',
  recepcionista: 'recepcao',
  profissional: 'profissional',
  paciente: null,
};

export function modeloDoPerfil(perfil: Perfil): ModeloAcesso | null {
  return MODELO_DO_PERFIL[perfil];
}

/**
 * O que o funcionário pode fazer (modelo do perfil mais as exceções da conta), para as telas decidirem o
 * que mostrar. `null` para o paciente.
 */
export function permissoesDoPerfil(perfil: Perfil, excecoes: Excecoes = {}): Permissoes | null {
  const modelo = modeloDoPerfil(perfil);
  return modelo ? permissoesEfetivas(modelo, excecoes) : null;
}

/** Funcionário, do ponto de vista da matriz. */
export interface Funcionario {
  /** Id da conta. */
  id: string;
  modelo: ModeloAcesso;
  /** Profissional vinculado à conta, se houver. */
  profissionalId: string | null;
  /** Permissões individuais da conta (exceções ao modelo). */
  excecoes?: Excecoes;
}

export function funcionarioDe(identidade: Pick<Identidade, 'id' | 'perfil' | 'profissionalId' | 'excecoes'>): Funcionario | null {
  const modelo = modeloDoPerfil(identidade.perfil);
  if (!modelo) return null;
  return { id: identidade.id, modelo, profissionalId: identidade.profissionalId, ...(identidade.excecoes ? { excecoes: identidade.excecoes } : {}) };
}

/** Alcance da ação para este funcionário: o modelo, ajustado pelas exceções da conta. */
export function alcanceDoFuncionario(funcionario: Funcionario, acao: Acao): Alcance | null {
  const ajuste = funcionario.excecoes?.[acao];
  if (ajuste === undefined) return alcanceDe(funcionario.modelo, acao);
  return ajuste === 'negado' ? null : ajuste;
}

/** De quem é o registro alvo. Basta informar o campo do dono da ação. */
export interface Registro {
  /** Profissional dono do registro (o da consulta, ou o próprio cadastro de profissional). */
  profissionalId?: string | null;
  /** Conta alvo. */
  contaId?: string | null;
}

/** O funcionário pode executar a ação sobre este registro? */
export function podeExecutar(funcionario: Funcionario, acao: Acao, registro: Registro): boolean {
  const alcance = alcanceDoFuncionario(funcionario, acao);
  if (alcance === 'equipe') return true;
  if (alcance !== 'proprios') return false;
  switch (DONO_DOS_REGISTROS[acao]) {
    case 'profissional': return funcionario.profissionalId !== null && registro.profissionalId === funcionario.profissionalId;
    case 'conta': return registro.contaId === funcionario.id;
    case null: return false;
  }
}
