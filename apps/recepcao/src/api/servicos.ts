import { chamar } from './cliente';
import type {
  Acao, Ajuste, Atividade, Autorizacao, Canal, ConfiguracaoEnvio, Consulta, ConsultaPaciente, DadosNovaConsulta, Delegaveis,
  DadosPedidoEspera, Disponibilidade, EdicaoPaciente, EntradaAuditoriaAcesso, ErroNaFila, EstadoConsumo, EventoPublicado, GradeAgenda, HorariosDisponiveis, IntervaloDisponibilidade, Lembrete,
  OrigemAutorizacao, PacienteDetalhado, PaginaLembretes, PaginaPacientes, PedidoEspera, Perfil, Permissoes, PermissoesDaConta, Profissional, ProfissionalPortal,
  RelatorioOperacional, Reprocessamento, Trilha, UsuarioListado, UsuarioSessao,
} from './tipos';

const id = encodeURIComponent;

export const acesso = {
  entrar: (email: string, senha: string) =>
    chamar<{ usuario: UsuarioSessao; token: string }>('/api/cadastro/usuarios/login', { metodo: 'POST', corpo: { email, senha } }),
  sair: () => chamar<unknown>('/api/cadastro/usuarios/logout', { metodo: 'POST' }),
  recuperarSenha: (email: string) =>
    chamar<{ mensagem: string }>('/api/cadastro/usuarios/recuperar-senha', { metodo: 'POST', corpo: { email } }),
  redefinirSenha: (codigo: string, novaSenha: string) =>
    chamar<unknown>('/api/cadastro/usuarios/redefinir-senha', { metodo: 'POST', corpo: { codigo, novaSenha } }),
};

export const agendamento = {
  consultas: (sinal?: AbortSignal) => chamar<Consulta[]>('/api/agendamento/consultas', { sinal }),
  agendar: (dados: DadosNovaConsulta) => chamar<Consulta>('/api/agendamento/consultas', { metodo: 'POST', corpo: dados, prazoMs: 10_000 }),
  remarcar: (idConsulta: string, inicio: string) =>
    chamar<Consulta>(`/api/agendamento/consultas/${id(idConsulta)}`, { metodo: 'PATCH', corpo: { inicio }, prazoMs: 10_000 }),
  cancelar: (idConsulta: string) =>
    chamar<Consulta>(`/api/agendamento/consultas/${id(idConsulta)}`, { metodo: 'DELETE', prazoMs: 10_000 }),
  mudarSituacao: (idConsulta: string, status: 'confirmada' | 'concluida' | 'falta') =>
    chamar<Consulta>(`/api/agendamento/consultas/${id(idConsulta)}/status`, { metodo: 'PATCH', corpo: { status }, prazoMs: 10_000 }),
  registrarChegada: (idConsulta: string, chegou: boolean) =>
    chamar<Consulta>(`/api/agendamento/consultas/${id(idConsulta)}/chegada`, { metodo: 'PATCH', corpo: { chegou }, prazoMs: 10_000 }),
  fila: (sinal?: AbortSignal) => chamar<PedidoEspera[]>('/api/agendamento/fila-espera', { sinal }),
  filaCompativel: (profissionalId: string, data: string, sinal?: AbortSignal) =>
    chamar<PedidoEspera[]>(`/api/agendamento/fila-espera/compativeis?${new URLSearchParams({ profissionalId, data })}`, { sinal }),
  incluirNaFila: (dados: DadosPedidoEspera) => chamar<PedidoEspera>('/api/agendamento/fila-espera', { metodo: 'POST', corpo: dados, prazoMs: 10_000 }),
  removerDaFila: (idPedido: string) => chamar<PedidoEspera>(`/api/agendamento/fila-espera/${id(idPedido)}`, { metodo: 'DELETE', prazoMs: 10_000 }),
  grade: (data: string, dias: number, sinal?: AbortSignal) =>
    chamar<GradeAgenda>(`/api/agendamento/consultas/grade?${new URLSearchParams({ data, dias: String(dias) })}`, { sinal }),
  profissionais: (sinal?: AbortSignal) => chamar<Profissional[]>('/api/agendamento/profissionais', { sinal }),
  cadastrarProfissional: (dados: { nome: string; especialidade: string }) =>
    chamar<Profissional>('/api/agendamento/profissionais', { metodo: 'POST', corpo: dados }),
  atualizarProfissional: (idProfissional: string, dados: { nome?: string; especialidade?: string; duracaoConsultaMinutos?: number }) =>
    chamar<Profissional>(`/api/agendamento/profissionais/${id(idProfissional)}`, { metodo: 'PATCH', corpo: dados }),
  definirStatusProfissional: (idProfissional: string, ativo: boolean) =>
    chamar<Profissional>(`/api/agendamento/profissionais/${id(idProfissional)}/status`, { metodo: 'PATCH', corpo: { ativo } }),
  disponibilidade: (idProfissional: string, sinal?: AbortSignal) =>
    chamar<Disponibilidade>(`/api/agendamento/profissionais/${id(idProfissional)}/disponibilidade`, { sinal }),
  definirDisponibilidade: (idProfissional: string, intervalos: IntervaloDisponibilidade[]) =>
    chamar<Disponibilidade>(`/api/agendamento/profissionais/${id(idProfissional)}/disponibilidade`, { metodo: 'PUT', corpo: { intervalos }, prazoMs: 10_000 }),
  eventos: (sinal?: AbortSignal) => chamar<EventoPublicado[]>('/api/agendamento/eventos?limite=40', { sinal }),
  relatorio: (filtro: { de: string; ate: string; profissionalId?: string }, sinal?: AbortSignal) => {
    const p = new URLSearchParams({ de: filtro.de, ate: filtro.ate });
    if (filtro.profissionalId) p.set('profissionalId', filtro.profissionalId);
    return chamar<RelatorioOperacional>(`/api/agendamento/indicadores/relatorio?${p}`, { sinal });
  },
  reenviarUltimoEvento: () => chamar<unknown>('/api/agendamento/demo/reenviar-ultimo-evento', { metodo: 'POST' }),
};

export const cadastro = {
  pacientes: (busca: string, pagina: number, tamanhoPagina = 20, sinal?: AbortSignal) =>
    chamar<PaginaPacientes>(`/api/cadastro/pacientes?${new URLSearchParams({ busca, pagina: String(pagina), tamanhoPagina: String(tamanhoPagina) })}`, { sinal }),
  buscarCpf: (cpf: string, sinal?: AbortSignal) =>
    chamar<{ paciente: Pick<PacienteDetalhado, 'id' | 'cpf' | 'nome' | 'telefone'> | null }>('/api/cadastro/pacientes/busca-cpf', { metodo: 'POST', corpo: { cpf }, sinal }),
  paciente: (idPaciente: string, sinal?: AbortSignal) => chamar<PacienteDetalhado>(`/api/cadastro/pacientes/${id(idPaciente)}`, { sinal }),
  atualizar: (idPaciente: string, dados: EdicaoPaciente) =>
    chamar<PacienteDetalhado>(`/api/cadastro/pacientes/${id(idPaciente)}`, { metodo: 'PATCH', corpo: dados, prazoMs: 10_000 }),
  historicoAutorizacoes: (idPaciente: string, sinal?: AbortSignal) =>
    chamar<{ historico: Autorizacao[] }>(`/api/cadastro/pacientes/${id(idPaciente)}/autorizacoes`, { sinal }),
  registrarAutorizacao: (idPaciente: string, dados: { canal: Canal; situacao: 'autorizado' | 'revogado'; origem: OrigemAutorizacao }) =>
    chamar<{ registro: Autorizacao; autorizacoes: Autorizacao[] }>(`/api/cadastro/pacientes/${id(idPaciente)}/autorizacoes`, { metodo: 'POST', corpo: dados, prazoMs: 10_000 }),
  usuarios: (sinal?: AbortSignal) => chamar<UsuarioListado[]>('/api/cadastro/usuarios', { sinal }),
  cadastrarUsuario: (dados: { nome: string; email: string; senha: string; perfil: Perfil; profissionalId?: string | null; pacienteId?: string | null }) =>
    chamar<UsuarioListado>('/api/cadastro/usuarios', { metodo: 'POST', corpo: dados }),
  atualizarUsuario: (idUsuario: string, dados: { nome?: string; email?: string; perfil?: Exclude<Perfil, 'paciente'>; profissionalId?: string | null }) =>
    chamar<UsuarioListado>(`/api/cadastro/usuarios/${id(idUsuario)}`, { metodo: 'PATCH', corpo: dados }),
  definirStatusUsuario: (idUsuario: string, ativo: boolean) =>
    chamar<UsuarioListado>(`/api/cadastro/usuarios/${id(idUsuario)}/status`, { metodo: 'PATCH', corpo: { ativo } }),
  atualizarMinhaConta: (dados: { nome?: string; email?: string }) =>
    chamar<UsuarioListado>('/api/cadastro/usuarios/minha-conta', { metodo: 'PATCH', corpo: dados }),
  trocarSenha: (senhaAtual: string, novaSenha: string) =>
    chamar<unknown>('/api/cadastro/usuarios/minha-conta/senha', { metodo: 'PATCH', corpo: { senhaAtual, novaSenha } }),
  /** O que a própria conta pode fazer agora, com as permissões individuais: a sessão aberta se atualiza por aqui. */
  minhasPermissoes: (sinal?: AbortSignal) =>
    chamar<{ permissoes: Permissoes | null }>('/api/cadastro/usuarios/minha-conta/permissoes', { sinal, prazoMs: 5000 }),
  permissoesUsuario: (idUsuario: string, sinal?: AbortSignal) =>
    chamar<PermissoesDaConta>(`/api/cadastro/usuarios/${id(idUsuario)}/permissoes`, { sinal }),
  /** Conceder (`equipe`/`proprios`) ou revogar (`negado`) uma ação na conta. */
  ajustarPermissao: (idUsuario: string, acao: Acao, ajuste: Ajuste) =>
    chamar<PermissoesDaConta>(`/api/cadastro/usuarios/${id(idUsuario)}/permissoes/${id(acao)}`, { metodo: 'PUT', corpo: { ajuste } }),
  restaurarPermissao: (idUsuario: string, acao: Acao) =>
    chamar<PermissoesDaConta>(`/api/cadastro/usuarios/${id(idUsuario)}/permissoes/${id(acao)}`, { metodo: 'DELETE' }),
  auditoriaUsuario: (idUsuario: string, sinal?: AbortSignal) =>
    chamar<EntradaAuditoriaAcesso[]>(`/api/cadastro/usuarios/${id(idUsuario)}/auditoria`, { sinal }),
  auditoriaAcesso: (sinal?: AbortSignal) => chamar<EntradaAuditoriaAcesso[]>('/api/cadastro/usuarios/auditoria/acesso?limite=50', { sinal }),
  delegaveis: (sinal?: AbortSignal) => chamar<Delegaveis>('/api/cadastro/usuarios/permissoes/delegaveis', { sinal }),
  definirDelegaveis: (acoes: Acao[]) =>
    chamar<{ acoes: Acao[] }>('/api/cadastro/usuarios/permissoes/delegaveis', { metodo: 'PUT', corpo: { acoes } }),
};

/** US-27: rotas que só o perfil paciente usa — a própria consulta, nunca a de outro paciente. */
export const portal = {
  profissionais: (sinal?: AbortSignal) => chamar<ProfissionalPortal[]>('/api/agendamento/profissionais', { sinal }),
  horariosDisponiveis: (profissionalId: string, data: string, sinal?: AbortSignal) =>
    chamar<HorariosDisponiveis>(`/api/agendamento/consultas/horarios-disponiveis?${new URLSearchParams({ profissionalId, data })}`, { sinal }),
  minhasConsultas: (sinal?: AbortSignal) => chamar<ConsultaPaciente[]>('/api/agendamento/pacientes/minha-conta/consultas', { sinal }),
  solicitar: (dados: { profissionalId: string; inicio: string }) =>
    chamar<ConsultaPaciente>('/api/agendamento/consultas/solicitar', { metodo: 'POST', corpo: dados, prazoMs: 10_000 }),
  confirmar: (idConsulta: string) =>
    chamar<ConsultaPaciente>(`/api/agendamento/consultas/${id(idConsulta)}/confirmar`, { metodo: 'PATCH', prazoMs: 10_000 }),
};

export interface FiltroPainel {
  situacoes: string[];
  de?: string;
  ate?: string;
  pagina: number;
  tamanhoPagina: number;
}

export function consultaDoPainel(f: FiltroPainel): string {
  const p = new URLSearchParams({ pagina: String(f.pagina), tamanhoPagina: String(f.tamanhoPagina) });
  if (f.situacoes.length) p.set('situacao', f.situacoes.join(','));
  if (f.de) p.set('de', f.de);
  if (f.ate) p.set('ate', f.ate);
  return p.toString();
}

export const notificacao = {
  lembretes: (sinal?: AbortSignal) => chamar<Lembrete[]>('/api/notificacao/lembretes', { sinal }),
  painel: (filtro: FiltroPainel, sinal?: AbortSignal) => chamar<PaginaLembretes>(`/api/notificacao/lembretes/painel?${consultaDoPainel(filtro)}`, { sinal }),
  trilha: (idConsulta: string, sinal?: AbortSignal) => chamar<Trilha>(`/api/notificacao/lembretes/${id(idConsulta)}/trilha`, { sinal }),
  resolver: (idConsulta: string, acao: 'reenviar' | 'manter_sem_reenvio') =>
    chamar<unknown>(`/api/notificacao/lembretes/${id(idConsulta)}/resolucao`, { metodo: 'POST', corpo: { acao } }),
  reenviar: (idConsulta: string) =>
    chamar<unknown>(`/api/notificacao/lembretes/${id(idConsulta)}/reenviar`, { metodo: 'POST', corpo: {} }),
  configuracaoEnvio: (sinal?: AbortSignal) => chamar<ConfiguracaoEnvio>('/api/notificacao/envio/configuracao', { sinal }),
  autorizacoes: (idPaciente: string, sinal?: AbortSignal) =>
    chamar<{ autorizacoes: { canal: string; situacao: string; versao: number }[] }>(`/api/notificacao/autorizacoes/${id(idPaciente)}`, { sinal }),
  atividades: (sinal?: AbortSignal) => chamar<Atividade[]>('/api/notificacao/atividades?limite=40', { sinal }),
  consumo: (sinal?: AbortSignal) => chamar<EstadoConsumo>('/api/notificacao/demo/consumo', { sinal }),
  definirConsumo: (ativo: boolean) => chamar<EstadoConsumo>('/api/notificacao/demo/consumo', { metodo: 'PUT', corpo: { ativo } }),
  errosNaFila: (sinal?: AbortSignal) => chamar<ErroNaFila[]>('/api/notificacao/operacao/erros', { sinal }),
  reprocessar: (idEvento: string) => chamar<unknown>(`/api/notificacao/operacao/erros/${id(idEvento)}/reprocessar`, { metodo: 'POST', corpo: {} }),
  reprocessamentos: (sinal?: AbortSignal) => chamar<Reprocessamento[]>('/api/notificacao/operacao/reprocessamentos', { sinal }),
};

export type NomeServico = 'agendamento' | 'cadastro' | 'notificacao';

export const saude = (servico: NomeServico, sinal?: AbortSignal) =>
  chamar<{ status: string }>(`/api/${servico}/saude`, { sinal, prazoMs: 4000 });
