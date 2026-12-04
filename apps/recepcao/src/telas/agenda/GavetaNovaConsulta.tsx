import { useMutation, useQuery } from '@tanstack/react-query';
import { ListPlus, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motivo, tipoDaFalha } from '../../api/cliente';
import { agendamento, cadastro } from '../../api/servicos';
import type { Consulta, PacienteDetalhado, PedidoEspera } from '../../api/tipos';
import { alcanceDe, TELAS } from '../../app/permissoes';
import { useUsuario } from '../../app/sessao';
import { dataCurta, hoje, momentoRecife } from '../../dominio/datas';
import { cpfCompleto, mascararCpfDigitado, mascararTelefoneDigitado, soDigitos, telefone } from '../../dominio/documentos';
import { pedidoCompativel as pedidoAceita } from '../../dominio/agenda';
import { Aviso, Campo, erroTelefone, PacienteEncontrado, Sobreposicao } from '../../ui/componentes';

type PacienteEncontrado = Pick<PacienteDetalhado, 'id' | 'cpf' | 'nome' | 'telefone'>;
type Busca =
  | { estado: 'inicial' | 'buscando' | 'novo' }
  | { estado: 'encontrado'; paciente: PacienteEncontrado }
  | { estado: 'indisponivel'; manual: boolean };

interface Props {
  diaSugerido: string;
  /** Vindo de um horário livre da grade: já escolhe o profissional e a hora. */
  sugestao?: { profissionalId: string; horario: string };
  aoFechar: () => void;
  aoAgendar: (consulta: Consulta) => Promise<unknown>;
  aoFalhar: () => Promise<unknown>;
}

export function GavetaNovaConsulta({ diaSugerido, sugestao, aoFechar, aoAgendar, aoFalhar }: Props) {
  const usuario = useUsuario();
  const podeAcessarFila = TELAS.filaEspera(usuario);
  const soProprios = alcanceDe(usuario, 'consulta.agendar') === 'proprios';
  const [cpf, setCpf] = useState('');
  const [busca, setBusca] = useState<Busca>({ estado: 'inicial' });
  const [nome, setNome] = useState('');
  const [fone, setFone] = useState('');
  const [profissional, setProfissional] = useState(soProprios ? usuario.profissionalId ?? '' : sugestao?.profissionalId ?? '');
  const [dia, setDia] = useState(diaSugerido);
  const [horario, setHorario] = useState(sugestao?.horario ?? '09:00');
  const [erro, setErro] = useState<string | null>(null);
  /** US-31: pedido da fila de espera escolhido; sai da fila junto com o agendamento. */
  const [daFila, setDaFila] = useState<PedidoEspera | null>(null);
  const pedido = useRef<AbortController | null>(null);

  const profissionais = useQuery({
    queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal), staleTime: 60_000,
    select: (lista) => soProprios ? lista.filter((p) => p.id === usuario.profissionalId) : lista,
  });
  const escolhido = profissionais.data?.find((p) => p.id === profissional);
  const fila = useQuery({
    queryKey: ['fila-compativel', profissional, dia],
    queryFn: ({ signal }) => agendamento.filaCompativel(profissional, dia, signal),
    enabled: podeAcessarFila && !!profissional && /^\d{4}-\d{2}-\d{2}$/.test(dia),
    staleTime: 10_000,
  });
  const filaVisivel = podeAcessarFila ? (fila.data ?? []).filter((x) => x.id !== daFila?.id) : [];

  const usarDaFila = (x: PedidoEspera) => {
    pedido.current?.abort();
    setErro(null);
    setDaFila(x);
    setCpf(mascararCpfDigitado(x.pacienteCpf));
    setNome(x.pacienteNome);
    setFone(telefone(x.pacienteTelefone));
    setBusca(x.idPaciente
      ? { estado: 'encontrado', paciente: { id: x.idPaciente, cpf: x.pacienteCpf, nome: x.pacienteNome, telefone: x.pacienteTelefone } }
      : { estado: 'novo' });
  };

  useEffect(() => () => pedido.current?.abort(), []);

  const buscar = async (valor = cpf) => {
    if (!cpfCompleto(valor)) return;
    pedido.current?.abort();
    const controle = new AbortController();
    pedido.current = controle;
    setBusca({ estado: 'buscando' });
    try {
      const { paciente } = await cadastro.buscarCpf(valor, controle.signal);
      if (controle.signal.aborted) return;
      if (paciente) {
        setBusca({ estado: 'encontrado', paciente });
        setNome(paciente.nome);
        setFone(telefone(paciente.telefone));
      } else {
        setBusca({ estado: 'novo' });
      }
    } catch {
      if (!controle.signal.aborted) setBusca({ estado: 'indisponivel', manual: false });
    }
  };

  const mudarCpf = (valor: string) => {
    const mascarado = mascararCpfDigitado(valor);
    if (soDigitos(mascarado) === soDigitos(cpf)) { setCpf(mascarado); return; }
    setCpf(mascarado);
    setErro(null);
    setDaFila(null);
    setNome('');
    setFone('');
    pedido.current?.abort();
    setBusca({ estado: 'inicial' });
    if (cpfCompleto(mascarado)) void buscar(mascarado);
  };

  const encontrado = busca.estado === 'encontrado' ? busca.paciente : null;
  const digitarDados = busca.estado === 'novo' || (busca.estado === 'indisponivel' && busca.manual);
  const pronto = !!escolhido && (encontrado !== null || (digitarDados && nome.trim().length >= 3 && soDigitos(fone).length >= 10));

  const falta = !cpfCompleto(cpf) && !daFila ? 'Digite o CPF do paciente.'
    : busca.estado === 'buscando' ? 'Procurando o CPF no Cadastro…'
    : busca.estado === 'indisponivel' && !busca.manual ? 'O Cadastro não respondeu: busque de novo ou digite os dados.'
    : digitarDados && nome.trim().length < 3 ? 'Falta o nome do paciente.'
    : digitarDados && soDigitos(fone).length < 10 ? 'Falta o telefone do paciente.'
    : !escolhido ? 'Escolha o profissional.'
    : null;

  const agendar = useMutation({
    mutationFn: () => agendamento.agendar({
      idPaciente: encontrado?.id,
      nome: nome.trim(),
      cpf,
      telefone: encontrado ? encontrado.telefone : fone,
      profissional: escolhido!.nome,
      especialidade: escolhido!.especialidade,
      inicio: momentoRecife(dia, horario),
      idPedidoEspera: podeAcessarFila && daFila && escolhido && pedidoAceita(daFila, escolhido, dia) ? daFila.id : undefined,
    }),
    onSuccess: async (consulta) => { await aoAgendar(consulta); aoFechar(); },
    onError: (falha) => {
      setErro(tipoDaFalha(falha) === 'incerta'
        ? 'O Agendamento não respondeu, então não dá para saber se a consulta foi gravada. Confira a agenda antes de tentar de novo.'
        : `A consulta não foi agendada: ${motivo(falha)}.`);
      void aoFalhar();
    },
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!pronto || agendar.isPending) return;
    setErro(null);
    agendar.mutate();
  };

  return (
    <Sobreposicao lado titulo="Nova consulta" subtitulo="Busque pelo CPF: quem já é paciente não precisa digitar de novo." aoFechar={aoFechar} notaRodape={pronto ? null : falta} rodape={<>
      <button type="button" className="botao botao--secundario" onClick={aoFechar}>Voltar</button>
      <button type="submit" form="nova-consulta" className="botao botao--primario" disabled={!pronto || agendar.isPending}>
        {agendar.isPending ? 'Agendando…' : 'Agendar consulta'}
      </button>
    </>}>
      <form id="nova-consulta" className="formulario" onSubmit={enviar}>
        {daFila && (
          <Aviso tom="info" acao={<button type="button" className="botao botao--quieto" onClick={() => mudarCpf('')}>Não usar</button>}>
            Agendando para <strong>{daFila.pacienteNome}</strong>, da fila de espera.
            {escolhido && !pedidoAceita(daFila, escolhido, dia) ? ' Este profissional ou dia não atende ao pedido: o paciente continuará na fila.' : ' Ao agendar, o pedido sai da fila.'}
          </Aviso>
        )}
        {filaVisivel.length > 0 && (
          <fieldset className="formulario__grupo fila-sugestoes">
            <legend><ListPlus size={16} aria-hidden="true" /> Fila de espera</legend>
            <p className="nota">{filaVisivel.length === 1 ? '1 paciente aceita' : `${filaVisivel.length} pacientes aceitam`} este profissional neste dia, do pedido mais antigo para o mais novo.</p>
            <ul className="fila-sugestoes__lista">
              {filaVisivel.map((x) => (
                <li key={x.id} className="fila-sugestoes__item">
                  <div>
                    <p className="fila-sugestoes__nome">{x.pacienteNome}</p>
                    <p className="nota">
                      {x.especialidade}, de {dataCurta(`${x.desde}T12:00:00-03:00`)} a {dataCurta(`${x.ate}T12:00:00-03:00`)}
                      {x.observacao && <> · {x.observacao}</>}
                    </p>
                  </div>
                  <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => usarDaFila(x)}>Usar</button>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <fieldset className="formulario__grupo">
          <legend>Paciente</legend>
          <div className="busca-cpf">
            <Campo rotulo="CPF" dica="O Cadastro reconhece quem já é paciente e preenche os dados.">
              <input inputMode="numeric" placeholder="000.000.000-00" value={cpf} autoComplete="off"
                onChange={(e) => mudarCpf(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscar(); } }} />
            </Campo>
            <button type="button" className="botao botao--secundario" disabled={!cpfCompleto(cpf) || busca.estado === 'buscando' || !!encontrado} onClick={() => void buscar()}>
              <Search size={16} aria-hidden="true" /> {busca.estado === 'indisponivel' ? 'Buscar de novo' : 'Buscar'}
            </button>
          </div>

          <div role="status" className="busca-cpf__resultado">
            {busca.estado === 'buscando' && <p className="nota">Procurando no Cadastro…</p>}
            {encontrado && (
              <PacienteEncontrado nome={encontrado.nome} telefone={telefone(encontrado.telefone)}>
                A consulta será ligada a este cadastro, sem digitar de novo.
              </PacienteEncontrado>
            )}
            {busca.estado === 'novo' && <Aviso tom="info"><strong>Paciente novo.</strong> Preencha nome e telefone: o cadastro é criado junto com a consulta.</Aviso>}
            {busca.estado === 'indisponivel' && (
              <Aviso tom="alerta" acao={!busca.manual && (
                <button type="button" className="botao botao--secundario" onClick={() => setBusca({ estado: 'indisponivel', manual: true })}>Digitar os dados</button>
              )}>
                O Cadastro não respondeu. Você pode buscar de novo ou digitar os dados. Nesse caso, a consulta fica com o vínculo pendente até o Cadastro voltar e reconhecer o CPF.
              </Aviso>
            )}
          </div>

          {digitarDados && (
            <div className="formulario__linha">
              <Campo rotulo="Nome completo">
                <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" required />
              </Campo>
              <Campo rotulo="Telefone (WhatsApp)" erro={erroTelefone(fone)}>
                <input inputMode="tel" placeholder="(81) 90000-0000" value={fone} onChange={(e) => setFone(mascararTelefoneDigitado(e.target.value))} required />
              </Campo>
            </div>
          )}
        </fieldset>

        <fieldset className="formulario__grupo">
          <legend>Consulta</legend>
          <Campo rotulo="Profissional" erro={profissionais.isError ? 'Não foi possível carregar os profissionais. Feche e abra de novo.' : null}
            dica={profissionais.data?.length === 0 ? 'Nenhum profissional cadastrado. A administração cadastra em Equipe e acessos.' : escolhido?.especialidade}>
            <select value={profissional} onChange={(e) => setProfissional(e.target.value)} required disabled={!profissionais.data?.length}>
              <option value="">{profissionais.isLoading ? 'Carregando…' : 'Escolha'}</option>
              {profissionais.data?.map((p) => <option key={p.id} value={p.id}>{p.nome} · {p.especialidade}</option>)}
            </select>
          </Campo>
          <div className="formulario__linha">
            <Campo rotulo="Data">
              <input type="date" min={hoje()} value={dia} onChange={(e) => setDia(e.target.value)} required />
            </Campo>
            <Campo rotulo="Horário">
              <input type="time" step={300} value={horario} onChange={(e) => setHorario(e.target.value)} required />
            </Campo>
          </div>
        </fieldset>

        {erro && <Aviso tom="perigo">{erro}</Aviso>}
      </form>
    </Sobreposicao>
  );
}
