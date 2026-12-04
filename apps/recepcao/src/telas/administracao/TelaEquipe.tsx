import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Pencil, Search, UserCheck, UserX } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { NOME_PERFIL, pode } from '../../app/permissoes';
import { useSessao, useUsuario } from '../../app/sessao';
import { motivo, statusDe } from '../../api/cliente';
import { agendamento, cadastro } from '../../api/servicos';
import type { PacienteDetalhado, Perfil, Profissional, UsuarioListado } from '../../api/tipos';
import { cpfCompleto, mascararCpfDigitado, soDigitos, telefone } from '../../dominio/documentos';
import { Avatar, Aviso, CabecalhoTela, Campo, Carregando, Confirmacao, EntradaSenha, MenuAcoes, Selo, Sobreposicao, TopoCartao } from '../../ui/componentes';
import { GavetaDisponibilidade } from './GavetaDisponibilidade';
import { AcoesDelegaveis, BotaoPermissoes, DialogoPermissoes, PermissoesDaEquipe, TrilhaAcesso } from './PermissoesIndividuais';

/**
 * Cada seção aparece conforme a matriz de acesso: o gerente cuida dos profissionais e ajusta as permissões
 * individuais da equipe (o que o administrador liberou); o administrador cuida das contas e do que o gerente delega.
 */
export function TelaEquipe() {
  const eu = useUsuario();
  const profissionais = pode(eu, 'profissional.gerenciar');
  const acessos = pode(eu, 'funcionario.gerenciar');
  const ajustes = pode(eu, 'funcionario.ajustarPermissoes');
  const comAcessos = acessos || ajustes;
  return (
    <div className="tela">
      <CabecalhoTela
        titulo={comAcessos ? 'Equipe e acessos' : 'Profissionais'}
        descricao={acessos ? 'Profissionais que atendem na clínica, as pessoas que podem entrar no sistema e o que cada uma pode fazer.'
          : ajustes ? 'Profissionais que atendem na clínica e as permissões individuais da equipe.'
          : 'Profissionais que atendem na clínica e seus horários.'}
      />
      <div className={profissionais && comAcessos ? 'colunas colunas--iguais' : undefined}>
        {profissionais && <Profissionais disponibilidade={pode(eu, 'profissional.definirDisponibilidade')} />}
        {acessos ? <Usuarios ajustes={ajustes} /> : ajustes && <PermissoesDaEquipe />}
      </div>
      {acessos && (
        <div className="colunas colunas--iguais">
          <AcoesDelegaveis />
          <TrilhaAcesso />
        </div>
      )}
    </div>
  );
}

function Profissionais({ disponibilidade }: { disponibilidade: boolean }) {
  const cliente = useQueryClient();
  const lista = useQuery({ queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal) });
  const [nome, setNome] = useState('');
  const [especialidade, setEspecialidade] = useState('');
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'perigo'; texto: string } | null>(null);
  const [editando, setEditando] = useState<Profissional | null>(null);
  const [configurando, setConfigurando] = useState<Profissional | null>(null);
  const [desativando, setDesativando] = useState<Profissional | null>(null);
  const [erroDesativar, setErroDesativar] = useState<string | null>(null);

  const cadastrar = useMutation({
    mutationFn: () => agendamento.cadastrarProfissional({ nome: nome.trim(), especialidade: especialidade.trim() }),
    onSuccess: (p) => { setAviso({ tom: 'ok', texto: `${p.nome} cadastrado.` }); setNome(''); setEspecialidade(''); void cliente.invalidateQueries({ queryKey: ['profissionais'] }); },
    onError: (e) => setAviso({ tom: 'perigo', texto: statusDe(e) === 409 ? 'Já existe um profissional com esse nome.' : `Não foi possível cadastrar: ${motivo(e)}.` }),
  });
  const enviar = (e: FormEvent) => { e.preventDefault(); setAviso(null); cadastrar.mutate(); };

  const definirStatus = useMutation({
    mutationFn: ({ id, ativo }: { id: string; ativo: boolean }) => agendamento.definirStatusProfissional(id, ativo),
    onSuccess: () => { setDesativando(null); setErroDesativar(null); void cliente.invalidateQueries({ queryKey: ['profissionais'] }); },
    onError: (e) => {
      const texto = `Não foi possível alterar: ${motivo(e)}.`;
      // Ativar não tem diálogo (ação direta); desativar mostra o erro dentro do diálogo aberto.
      if (desativando) setErroDesativar(texto); else setAviso({ tom: 'perigo', texto });
    },
  });

  return (
    <section className="bloco" aria-labelledby="titulo-profissionais">
      <TopoCartao titulo="Profissionais" id="titulo-profissionais"
        meta={lista.data && `${lista.data.filter((p) => p.ativo).length} atendendo${lista.data.some((p) => !p.ativo) ? ` · ${lista.data.filter((p) => !p.ativo).length} inativo${lista.data.filter((p) => !p.ativo).length > 1 ? 's' : ''}` : ''}`} />
      {lista.isPending && <Carregando />}
      {lista.isError && <Aviso tom="perigo">Não foi possível carregar: {motivo(lista.error)}.</Aviso>}
      {lista.data?.length === 0 && <p className="nota">Nenhum profissional ainda. Sem eles não dá para agendar consultas.</p>}
      <ul className="pessoas">
        {lista.data?.map((p) => (
          <li key={p.id} className={`pessoa-linha ${p.ativo ? '' : 'pessoa-linha--inativa'}`}>
            <Avatar nome={p.nome} />
            <div className="pessoa-linha__quem">
              <strong>{p.nome}</strong>
              <span>{p.especialidade} · {p.duracaoConsultaMinutos} min</span>
            </div>
            {p.ativo ? <Selo tom="ok">Atendendo</Selo> : <Selo>Inativo</Selo>}
            <div className="pessoa-linha__acoes">
              <button type="button" className="botao botao--quieto botao--icone botao--pequeno" onClick={() => setEditando(p)} aria-label={`Editar ${p.nome}`} title="Editar">
                <Pencil size={16} aria-hidden="true" />
              </button>
              <MenuAcoes rotulo={`Mais ações para ${p.nome}`} itens={[
                ...(disponibilidade ? [{ texto: 'Horários de atendimento', icone: <Clock size={16} aria-hidden="true" />, aoEscolher: () => setConfigurando(p) }] : []),
                p.ativo
                  ? { texto: 'Desativar', icone: <UserX size={16} aria-hidden="true" />, perigo: true, desabilitado: definirStatus.isPending, aoEscolher: () => setDesativando(p) }
                  : { texto: 'Reativar', icone: <UserCheck size={16} aria-hidden="true" />, desabilitado: definirStatus.isPending, aoEscolher: () => definirStatus.mutate({ id: p.id, ativo: true }) },
              ]} />
            </div>
          </li>
        ))}
      </ul>
      <form className="formulario subcartao" onSubmit={enviar}>
        <h3 className="formulario__titulo">Cadastrar profissional</h3>
        <div className="formulario__linha">
          <Campo rotulo="Nome"><input required minLength={3} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Dra. Ana Fictícia" /></Campo>
          <Campo rotulo="Especialidade"><input required minLength={2} maxLength={120} value={especialidade} onChange={(e) => setEspecialidade(e.target.value)} placeholder="Cardiologia" /></Campo>
        </div>
        {aviso && <Aviso tom={aviso.tom}>{aviso.texto}</Aviso>}
        <div className="formulario__acoes"><button className="botao botao--primario" disabled={cadastrar.isPending}>{cadastrar.isPending ? 'Cadastrando…' : 'Cadastrar profissional'}</button></div>
      </form>

      {editando && (
        <DialogoEditarProfissional
          profissional={editando}
          aoFechar={() => setEditando(null)}
          aoSalvo={() => { setEditando(null); void cliente.invalidateQueries({ queryKey: ['profissionais'] }); }}
        />
      )}
      {configurando && <GavetaDisponibilidade profissional={configurando} aoFechar={() => setConfigurando(null)} />}
      {desativando && (
        <Confirmacao
          titulo={`Desativar ${desativando.nome}?`}
          confirmar="Desativar"
          perigo
          ocupado={definirStatus.isPending}
          erro={erroDesativar}
          aoFechar={() => { setDesativando(null); setErroDesativar(null); }}
          aoConfirmar={() => definirStatus.mutate({ id: desativando.id, ativo: false })}
        >
          <p>Profissional inativo não recebe novas consultas. As consultas já marcadas continuam normalmente.</p>
        </Confirmacao>
      )}
    </section>
  );
}

type PacienteEncontrado = Pick<PacienteDetalhado, 'id' | 'cpf' | 'nome' | 'telefone'>;
type BuscaPaciente =
  | { estado: 'inicial' | 'buscando' | 'nao-encontrado' | 'indisponivel' }
  | { estado: 'encontrado'; paciente: PacienteEncontrado };

function DialogoEditarProfissional({ profissional, aoFechar, aoSalvo }: { profissional: Profissional; aoFechar: () => void; aoSalvo: () => void }) {
  const [nome, setNome] = useState(profissional.nome);
  const [especialidade, setEspecialidade] = useState(profissional.especialidade);
  const [duracao, setDuracao] = useState(profissional.duracaoConsultaMinutos);
  const [erro, setErro] = useState<string | null>(null);

  const salvar = useMutation({
    mutationFn: () => agendamento.atualizarProfissional(profissional.id, {
      nome: nome.trim(), especialidade: especialidade.trim(), duracaoConsultaMinutos: duracao,
    }),
    onSuccess: aoSalvo,
    onError: (e) => setErro(statusDe(e) === 409 ? 'Já existe um profissional com esse nome.' : `Não foi possível salvar: ${motivo(e)}.`),
  });

  const enviar = (e: FormEvent) => { e.preventDefault(); if (salvar.isPending) return; setErro(null); salvar.mutate(); };

  return (
    <Sobreposicao titulo={`Editar ${profissional.nome}`} largura="estreita" aoFechar={aoFechar}
      rodape={<>
        <button type="button" className="botao botao--secundario" onClick={aoFechar}>Voltar</button>
        <button type="submit" form="editar-profissional" className="botao botao--primario" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando…' : 'Salvar'}</button>
      </>}>
      <form id="editar-profissional" className="formulario" onSubmit={enviar}>
        <Campo rotulo="Nome"><input required minLength={3} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
        <Campo rotulo="Especialidade"><input required minLength={2} maxLength={120} value={especialidade} onChange={(e) => setEspecialidade(e.target.value)} /></Campo>
        <Campo rotulo="Duração de cada consulta (minutos)" dica="De 5 a 240 minutos.">
          <input type="number" required min={5} max={240} value={duracao} onChange={(e) => setDuracao(Number(e.target.value))} />
        </Campo>
        {erro && <Aviso tom="perigo">{erro}</Aviso>}
      </form>
    </Sobreposicao>
  );
}

function Usuarios({ ajustes }: { ajustes: boolean }) {
  const cliente = useQueryClient();
  const eu = useUsuario();
  const { atualizarUsuario } = useSessao();
  const lista = useQuery({ queryKey: ['usuarios'], queryFn: ({ signal }) => cadastro.usuarios(signal) });
  const profissionais = useQuery({ queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal) });
  const [form, setForm] = useState({ nome: '', email: '', senha: '', perfil: 'recepcionista' as Perfil, profissionalId: '', cpf: '' });
  const [buscaPaciente, setBuscaPaciente] = useState<BuscaPaciente>({ estado: 'inicial' });
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'perigo'; texto: string } | null>(null);
  const [editando, setEditando] = useState<UsuarioListado | null>(null);
  const [permissoes, setPermissoes] = useState<UsuarioListado | null>(null);
  const [desativando, setDesativando] = useState<UsuarioListado | null>(null);
  const [erroDesativar, setErroDesativar] = useState<string | null>(null);
  const pedidoCpf = useRef<AbortController | null>(null);
  const mudar = (dados: Partial<typeof form>) => setForm((f) => ({ ...f, ...dados }));
  const nomeProfissional = (id: string | null) => profissionais.data?.find((p) => p.id === id)?.nome;

  const pacienteEncontrado = buscaPaciente.estado === 'encontrado' ? buscaPaciente.paciente : null;

  const mudarPerfil = (perfil: Perfil) => {
    pedidoCpf.current?.abort();
    setBuscaPaciente({ estado: 'inicial' });
    mudar({ perfil, profissionalId: '', cpf: '', nome: perfil === 'paciente' ? '' : form.nome });
  };

  const buscarPaciente = async (valor: string) => {
    if (!cpfCompleto(valor)) return;
    pedidoCpf.current?.abort();
    const controle = new AbortController();
    pedidoCpf.current = controle;
    setBuscaPaciente({ estado: 'buscando' });
    try {
      const { paciente } = await cadastro.buscarCpf(valor, controle.signal);
      if (controle.signal.aborted) return;
      if (paciente) { setBuscaPaciente({ estado: 'encontrado', paciente }); mudar({ nome: paciente.nome }); }
      else setBuscaPaciente({ estado: 'nao-encontrado' });
    } catch {
      if (!controle.signal.aborted) setBuscaPaciente({ estado: 'indisponivel' });
    }
  };

  const mudarCpf = (valor: string) => {
    const mascarado = mascararCpfDigitado(valor);
    if (soDigitos(mascarado) === soDigitos(form.cpf)) { mudar({ cpf: mascarado }); return; }
    pedidoCpf.current?.abort();
    setBuscaPaciente({ estado: 'inicial' });
    mudar({ cpf: mascarado, nome: '' });
    if (cpfCompleto(mascarado)) void buscarPaciente(mascarado);
  };

  const prontoParaCriar = form.perfil !== 'paciente' || !!pacienteEncontrado;

  const cadastrar = useMutation({
    mutationFn: () => cadastro.cadastrarUsuario({
      nome: form.nome.trim(), email: form.email.trim(), senha: form.senha, perfil: form.perfil,
      profissionalId: form.perfil === 'profissional' ? form.profissionalId : null,
      pacienteId: form.perfil === 'paciente' ? pacienteEncontrado?.id : null,
    }),
    onSuccess: (u) => {
      setAviso({ tom: 'ok', texto: `Acesso criado para ${u.nome}. Entregue a senha inicial pessoalmente.` });
      setForm({ nome: '', email: '', senha: '', perfil: 'recepcionista', profissionalId: '', cpf: '' });
      setBuscaPaciente({ estado: 'inicial' });
      void cliente.invalidateQueries({ queryKey: ['usuarios'] });
    },
    onError: (e) => setAviso({ tom: 'perigo', texto: statusDe(e) === 409 ? `${motivo(e)}.` : `Não foi possível criar o acesso: ${motivo(e)}.` }),
  });
  const enviar = (e: FormEvent) => { e.preventDefault(); if (!prontoParaCriar || cadastrar.isPending) return; setAviso(null); cadastrar.mutate(); };

  const definirStatus = useMutation({
    mutationFn: ({ id, ativo }: { id: string; ativo: boolean }) => cadastro.definirStatusUsuario(id, ativo),
    onSuccess: () => { setDesativando(null); setErroDesativar(null); void cliente.invalidateQueries({ queryKey: ['usuarios'] }); },
    onError: (e) => {
      const texto = `Não foi possível alterar: ${motivo(e)}.`;
      // Ativar não tem diálogo (ação direta); desativar mostra o erro dentro do diálogo aberto.
      if (desativando) setErroDesativar(texto); else setAviso({ tom: 'perigo', texto });
    },
  });

  return (
    <section className="bloco" aria-labelledby="titulo-usuarios">
      <TopoCartao titulo="Acessos ao sistema" id="titulo-usuarios"
        meta={lista.data && `${lista.data.filter((u) => u.ativo).length} ativo${lista.data.filter((u) => u.ativo).length === 1 ? '' : 's'}`} />
      {lista.isPending && <Carregando />}
      {lista.isError && <Aviso tom="perigo">Não foi possível carregar: {motivo(lista.error)}.</Aviso>}
      <ul className="pessoas">
        {lista.data?.map((u) => (
          <li key={u.id} className={`pessoa-linha ${u.ativo ? '' : 'pessoa-linha--inativa'}`}>
            <Avatar nome={u.nome} cor={u.id === eu.id ? 'forte' : undefined} />
            <div className="pessoa-linha__quem">
              <strong>{u.nome}{u.id === eu.id && <span className="pessoa-linha__voce"> · você</span>}</strong>
              <span>{u.email}</span>
            </div>
            <span className={`perfil-pilula perfil-pilula--${u.perfil}`} title={u.perfil === 'profissional' && nomeProfissional(u.profissionalId) ? `Agenda de ${nomeProfissional(u.profissionalId)}` : undefined}>
              {NOME_PERFIL[u.perfil]}
            </span>
            <div className="pessoa-linha__acoes">
              {!u.ativo && <Selo>Inativo</Selo>}
              <button type="button" className="botao botao--quieto botao--icone botao--pequeno" onClick={() => setEditando(u)} aria-label={`Editar ${u.nome}`} title="Editar">
                <Pencil size={16} aria-hidden="true" />
              </button>
              {ajustes && <BotaoPermissoes usuario={u} aoAbrir={setPermissoes} />}
              {!(u.ativo && u.id === eu.id) && (
                <button type="button" className={`botao botao--pequeno ${u.ativo ? 'botao--perigo' : 'botao--secundario'}`}
                  disabled={definirStatus.isPending && definirStatus.variables?.id === u.id}
                  onClick={() => (u.ativo ? setDesativando(u) : definirStatus.mutate({ id: u.id, ativo: true }))}>
                  {u.ativo ? 'Desativar' : 'Reativar'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form className="formulario subcartao" onSubmit={enviar}>
        <h3 className="formulario__titulo">Criar acesso</h3>
        <div className="campo">
          <span className="campo__rotulo" id="rotulo-perfil">Perfil</span>
          <div className="segmentado segmentado--largo" role="group" aria-labelledby="rotulo-perfil">
            {(['recepcionista', 'profissional', 'gerente', 'administrador', 'paciente'] as Perfil[]).map((p) => (
              <button key={p} type="button" aria-pressed={form.perfil === p}
                className={`segmentado__item ${form.perfil === p ? 'segmentado__item--ativo' : ''}`} onClick={() => mudarPerfil(p)}>
                {NOME_PERFIL[p]}
              </button>
            ))}
          </div>
        </div>

        {form.perfil === 'paciente' && (
          <div className="busca-cpf">
            <Campo rotulo="CPF do paciente" dica="O paciente precisa já estar cadastrado em Pacientes.">
              <input inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} autoComplete="off"
                onChange={(e) => mudarCpf(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscarPaciente(form.cpf); } }} />
            </Campo>
            <button type="button" className="botao botao--secundario" disabled={!cpfCompleto(form.cpf) || buscaPaciente.estado === 'buscando' || !!pacienteEncontrado}
              onClick={() => void buscarPaciente(form.cpf)}>
              <Search size={16} aria-hidden="true" /> {buscaPaciente.estado === 'indisponivel' ? 'Buscar de novo' : 'Buscar'}
            </button>
          </div>
        )}
        {form.perfil === 'paciente' && (
          <div role="status" className="busca-cpf__resultado">
            {buscaPaciente.estado === 'buscando' && <p className="nota">Procurando no Cadastro…</p>}
            {pacienteEncontrado && (
              <div className="paciente-encontrado">
                <CheckCircle2 size={20} aria-hidden="true" />
                <div>
                  <p className="paciente-encontrado__nome">{pacienteEncontrado.nome}</p>
                  <p className="paciente-encontrado__fone">{telefone(pacienteEncontrado.telefone)}</p>
                </div>
              </div>
            )}
            {buscaPaciente.estado === 'nao-encontrado' && <p className="nota">Esse CPF ainda não tem cadastro. Cadastre o paciente primeiro em "Pacientes".</p>}
            {buscaPaciente.estado === 'indisponivel' && <Aviso tom="alerta">O Cadastro não respondeu. Tente buscar de novo.</Aviso>}
          </div>
        )}

        <div className="formulario__linha">
          <Campo rotulo="Nome"><input required minLength={3} maxLength={80} value={form.nome} onChange={(e) => mudar({ nome: e.target.value })} /></Campo>
          <Campo rotulo="E-mail"><input type="email" required value={form.email} onChange={(e) => mudar({ email: e.target.value })} autoComplete="off" /></Campo>
        </div>
        <Campo rotulo="Senha inicial" dica="Pelo menos 12 caracteres."><EntradaSenha required minLength={12} maxLength={128} value={form.senha} onChange={(e) => mudar({ senha: e.target.value })} autoComplete="new-password" /></Campo>
        {form.perfil === 'profissional' && (
          <Campo rotulo="Agenda de qual profissional" dica="A pessoa verá só as consultas deste profissional.">
            <select required value={form.profissionalId} onChange={(e) => mudar({ profissionalId: e.target.value })}>
              <option value="">Escolha</option>
              {profissionais.data?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </Campo>
        )}
        {aviso && <Aviso tom={aviso.tom}>{aviso.texto}</Aviso>}
        <div className="formulario__acoes"><button className="botao botao--primario" disabled={!prontoParaCriar || cadastrar.isPending}>{cadastrar.isPending ? 'Criando…' : 'Criar acesso'}</button></div>
      </form>

      {editando && (
        <DialogoEditarUsuario
          usuario={editando}
          profissionais={profissionais.data}
          aoFechar={() => setEditando(null)}
          aoSalvo={(u) => {
            setEditando(null);
            // A própria conta: reflete o nome novo na sessão, senão a barra lateral fica com o nome antigo.
            if (u.id === eu.id) atualizarUsuario({ nome: u.nome });
            void cliente.invalidateQueries({ queryKey: ['usuarios'] });
          }}
        />
      )}
      {permissoes && <DialogoPermissoes usuario={permissoes} aoFechar={() => setPermissoes(null)} />}
      {desativando && (
        <Confirmacao
          titulo={`Desativar o acesso de ${desativando.nome}?`}
          confirmar="Desativar"
          perigo
          ocupado={definirStatus.isPending}
          erro={erroDesativar}
          aoFechar={() => { setDesativando(null); setErroDesativar(null); }}
          aoConfirmar={() => definirStatus.mutate({ id: desativando.id, ativo: false })}
        >
          <p>A pessoa deixa de conseguir entrar no sistema. O acesso pode ser reativado depois.</p>
        </Confirmacao>
      )}
    </section>
  );
}

function DialogoEditarUsuario({ usuario, profissionais, aoFechar, aoSalvo }: {
  usuario: UsuarioListado; profissionais: Profissional[] | undefined; aoFechar: () => void; aoSalvo: (usuario: UsuarioListado) => void;
}) {
  const ehPaciente = usuario.perfil === 'paciente';
  const [nome, setNome] = useState(usuario.nome);
  const [email, setEmail] = useState(usuario.email);
  const [perfil, setPerfil] = useState<Exclude<Perfil, 'paciente'>>(usuario.perfil === 'paciente' ? 'recepcionista' : usuario.perfil);
  const [profissionalId, setProfissionalId] = useState(usuario.profissionalId ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const salvar = useMutation({
    mutationFn: () => cadastro.atualizarUsuario(usuario.id, ehPaciente
      ? { nome: nome.trim(), email: email.trim() }
      : { nome: nome.trim(), email: email.trim(), perfil, profissionalId: perfil === 'profissional' ? profissionalId : null }),
    onSuccess: aoSalvo,
    // 409 aqui pode ser e-mail duplicado OU a recusa de tirar o último administrador ativo — a mensagem
    // do Cadastro já distingue os dois casos, então é só repassar em vez de supor qual foi.
    onError: (e) => setErro(statusDe(e) === 409 ? `${motivo(e)}.` : `Não foi possível salvar: ${motivo(e)}.`),
  });

  const enviar = (e: FormEvent) => { e.preventDefault(); if (salvar.isPending) return; setErro(null); salvar.mutate(); };

  return (
    <Sobreposicao titulo={`Editar ${usuario.nome}`} largura="estreita" aoFechar={aoFechar}
      rodape={<>
        <button type="button" className="botao botao--secundario" onClick={aoFechar}>Voltar</button>
        <button type="submit" form="editar-usuario" className="botao botao--primario" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando…' : 'Salvar'}</button>
      </>}>
      <form id="editar-usuario" className="formulario" onSubmit={enviar}>
        <Campo rotulo="Nome"><input required minLength={3} maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
        <Campo rotulo="E-mail"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></Campo>
        {ehPaciente ? (
          <p className="nota">Esta conta é de um paciente (portal); o perfil não muda por aqui.</p>
        ) : (
          <>
            <Campo rotulo="Perfil">
              <select value={perfil} onChange={(e) => setPerfil(e.target.value as Exclude<Perfil, 'paciente'>)}>
                <option value="recepcionista">Recepção</option>
                <option value="profissional">Profissional</option>
                <option value="gerente">Gerência</option>
                <option value="administrador">Administração</option>
              </select>
            </Campo>
            {perfil === 'profissional' && (
              <Campo rotulo="Agenda de qual profissional" dica="A pessoa verá só as consultas deste profissional.">
                <select required value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)}>
                  <option value="">Escolha</option>
                  {profissionais?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </Campo>
            )}
          </>
        )}
        {erro && <Aviso tom="perigo">{erro}</Aviso>}
      </form>
    </Sobreposicao>
  );
}
