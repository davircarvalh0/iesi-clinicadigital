import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, BellRing, CalendarCheck, CheckCircle2, ClipboardCheck, DoorOpen, ListPlus, ServerCrash, UserX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useAgora, useLeitura } from '../../app/leitura';
import { useUsuario } from '../../app/sessao';
import { motivo } from '../../api/cliente';
import { agendamento, notificacao } from '../../api/servicos';
import type { Consulta, StatusLembrete } from '../../api/tipos';
import { emQuantoTempo, NOME_SITUACAO, textoDuracao } from '../../dominio/agenda';
import { chaveDia, dataCurta, diaPorExtenso, hoje, hora } from '../../dominio/datas';
import { pedidosComVaga, resumoDoDia } from '../../dominio/dia';
import { Atualizacao, Aviso, Avatar, CabecalhoTela, Carregando, Selo, Vazio } from '../../ui/componentes';

const INTERVALO_MS = 15_000;
/** Lembretes que pedem decisão da recepção (mesmos filtros da tela Lembretes). */
const LEMBRETES_COM_PROBLEMA: StatusLembrete[] = ['devolvido', 'incerto', 'falhou', 'bloqueado'];

/**
 * Visão do dia: pendências de hoje e próximos atendimentos, num lugar só.
 * Só leitura: cada pendência leva para a tela onde ela é resolvida.
 */
export function TelaVisaoDoDia() {
  const usuario = useUsuario();
  const agora = useAgora(30_000);
  const dia = hoje();
  const consultas = useLeitura(['consultas'], agendamento.consultas, { intervaloMs: INTERVALO_MS });
  const filtroLembretes = { situacoes: LEMBRETES_COM_PROBLEMA, de: dia, ate: dia, pagina: 1, tamanhoPagina: 1 };
  const lembretes = useLeitura(['painel-lembretes', filtroLembretes], (s) => notificacao.painel(filtroLembretes, s), { intervaloMs: INTERVALO_MS });
  const fila = useLeitura(['fila-espera'], agendamento.fila, { intervaloMs: 30_000 });
  const grade = useLeitura(['grade', dia, 1], (s) => agendamento.grade(dia, 1, s), { intervaloMs: 30_000 });
  const admin = usuario.perfil === 'administrador';
  const erros = useQuery({ queryKey: ['operacao', 'erros'], queryFn: ({ signal }) => notificacao.errosNaFila(signal), refetchInterval: 30_000, retry: false, enabled: admin });

  const resumo = resumoDoDia(consultas.data ?? [], agora);
  const carregado = consultas.data !== undefined;
  const qtdLembretes = lembretes.data ? LEMBRETES_COM_PROBLEMA.reduce((n, s) => n + (lembretes.data.contagem[s] ?? 0), 0) : null;
  const comVaga = pedidosComVaga(fila.data ?? [], grade.data);
  const maisAntiga = resumo.aFechar[0];

  const pendencias: Pendencia[] = [
    { id: 'confirmar', icone: <CalendarCheck size={20} />, tom: 'alerta', numero: carregado ? resumo.aConfirmar.length : null,
      titulo: 'A confirmar', texto: 'Consultas de hoje que o paciente ainda não confirmou.', para: '/agenda?visao=turno', acao: 'Abrir o turno' },
    { id: 'nao-chegaram', icone: <UserX size={20} />, tom: 'info', numero: carregado ? resumo.naoChegaram.length : null,
      titulo: 'Não chegaram', texto: 'Já começaram e o paciente não fez check-in.', para: '/agenda?visao=turno', acao: 'Abrir o turno' },
    { id: 'fechar', icone: <ClipboardCheck size={20} />, tom: 'alerta', numero: carregado ? resumo.aFechar.length : null,
      titulo: 'A fechar', texto: maisAntiga ? `Já terminaram sem registro de concluída ou falta. A mais antiga é de ${dataCurta(maisAntiga.inicio)}.` : 'Consultas que já terminaram sem registro de concluída ou falta.',
      para: maisAntiga && chaveDia(maisAntiga.inicio) !== dia ? `/agenda?dia=${chaveDia(maisAntiga.inicio)}` : '/agenda', acao: 'Abrir a agenda' },
    { id: 'lembretes', icone: <BellRing size={20} />, tom: 'perigo', numero: qtdLembretes, erro: lembretes.isError && !lembretes.data,
      titulo: 'Lembretes com problema', texto: 'Falharam, voltaram (e-mail devolvido), foram bloqueados ou estão sem confirmação de envio.', para: `/lembretes?periodo=hoje&situacao=${LEMBRETES_COM_PROBLEMA.join(',')}`, acao: 'Ver lembretes' },
    { id: 'fila', icone: <ListPlus size={20} />, tom: 'marca', numero: fila.data && grade.data ? comVaga.length : null, erro: (fila.isError && !fila.data) || (grade.isError && !grade.data),
      titulo: 'Fila com vaga hoje', texto: 'Pedidos da fila de espera que cabem num horário livre de hoje.', para: '/fila-espera', acao: 'Ver fila de espera' },
    ...(admin ? [{ id: 'erros', icone: <ServerCrash size={20} />, tom: 'perigo' as const, numero: erros.data ? erros.data.length : null, erro: erros.isError,
      titulo: 'Eventos com erro', texto: 'Eventos que a Notificação não conseguiu processar.', para: '/administracao/operacao', acao: 'Abrir Operação' }] : []),
  ];
  const abertas = pendencias.filter((p) => p.numero !== null && p.numero > 0).length;

  return (
    <div className="tela">
      <CabecalhoTela titulo="Visão do dia" descricao={`${diaPorExtenso(agora)}. O que precisa de atenção hoje e quem vem a seguir.`}>
        <Atualizacao frescor={consultas.frescor} atualizadoEm={consultas.atualizadoEm} servico="Agendamento" compacto />
      </CabecalhoTela>

      {consultas.isError && !consultas.data && <Aviso tom="perigo">Não foi possível ler a agenda: {motivo(consultas.error)}.</Aviso>}

      <section aria-labelledby="titulo-pendencias" className="visao-dia__secao">
        <div className="visao-dia__topo">
          <h2 id="titulo-pendencias" className="bloco__titulo">Pendências</h2>
          {carregado && <span className="bloco__meta">{abertas ? `${abertas} ${abertas === 1 ? 'tipo pede' : 'tipos pedem'} ação` : 'Nada pendente agora'}</span>}
        </div>
        <ul className="pendencias">
          {pendencias.map((p) => <CartaoPendencia key={p.id} {...p} />)}
        </ul>
      </section>

      <section className="bloco bloco--lista" aria-labelledby="titulo-proximos">
        <div className="bloco__topo">
          <div className="bloco__cabeca">
            <h2 id="titulo-proximos" className="bloco__titulo">Próximos atendimentos</h2>
            <p className="bloco__meta">{carregado ? resumoProximos(resumo.proximas.length, resumo.naRecepcao.length) : 'Carregando…'}</p>
          </div>
          <Link to="/agenda" className="botao botao--secundario botao--pequeno">Agenda do dia <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        {!carregado && !consultas.isError && <Carregando />}
        {carregado && resumo.proximas.length + resumo.naRecepcao.length === 0 && (
          <Vazio icone={<CheckCircle2 size={22} />} titulo="Nenhum atendimento por vir hoje">Novas consultas de hoje aparecem aqui assim que forem marcadas.</Vazio>
        )}
        {(resumo.naRecepcao.length > 0 || resumo.proximas.length > 0) && (
          <ol className="horarios horarios--simples">
            {resumo.naRecepcao.map((c) => <LinhaAtendimento key={c.id} consulta={c} agora={agora} />)}
            {resumo.proximas.map((c) => <LinhaAtendimento key={c.id} consulta={c} agora={agora} />)}
          </ol>
        )}
      </section>
    </div>
  );
}

interface Pendencia {
  id: string;
  icone: ReactNode;
  tom: 'alerta' | 'info' | 'perigo' | 'marca';
  /** null = ainda sem leitura. */
  numero: number | null;
  erro?: boolean;
  titulo: string;
  texto: string;
  para: string;
  acao: string;
}

function CartaoPendencia({ icone, tom, numero, erro, titulo, texto, para, acao }: Pendencia) {
  const zerada = numero === 0;
  return (
    <li className={`pendencia pendencia--${zerada ? 'ok' : tom}`}>
      <span className="pendencia__icone" aria-hidden="true">{zerada ? <CheckCircle2 size={20} /> : erro ? <AlertTriangle size={20} /> : icone}</span>
      <div className="pendencia__texto">
        <p className="pendencia__titulo">
          <span className="pendencia__numero">{erro ? '—' : numero ?? '…'}</span> {titulo}
        </p>
        <p className="pendencia__descricao">{erro ? 'Serviço sem resposta agora. Tente de novo em instantes.' : texto}</p>
      </div>
      <Link to={para} className="pendencia__link">{acao}<span className="sr">: {titulo}</span> <ArrowRight size={16} aria-hidden="true" /></Link>
    </li>
  );
}

function resumoProximos(proximas: number, naRecepcao: number): string {
  const partes = [`${proximas} ${proximas === 1 ? 'consulta por vir' : 'consultas por vir'}`];
  if (naRecepcao) partes.push(`${naRecepcao} na recepção`);
  return partes.join(' · ');
}

function LinhaAtendimento({ consulta: c, agora }: { consulta: Consulta; agora: number }) {
  const situacao = NOME_SITUACAO[c.status];
  return (
    <li className="horario">
      <div className="horario__tempo">
        <time className="horario__hora" dateTime={c.inicio}>{hora(c.inicio)}</time>
        <span className="horario__duracao">{textoDuracao(c.duracaoMinutos ?? 30)}</span>
      </div>
      <Avatar nome={c.pacienteNome} />
      <div className="consulta">
        <div className="consulta__principal">
          <span className="consulta__paciente">{c.idPaciente ? <Link to={`/pacientes/${c.idPaciente}`}>{c.pacienteNome}</Link> : c.pacienteNome}</span>
          <span className="consulta__detalhes">{c.profissional} · {c.especialidade}</span>
        </div>
        <div className="consulta__situacao">
          {c.chegadaEm
            ? <Selo tom="ok"><DoorOpen size={12} aria-hidden="true" /> Chegou {hora(c.chegadaEm)}</Selo>
            : <><span className="visao-dia__quando">{emQuantoTempo(c.inicio, agora)}</span><Selo tom={situacao.tom}>{situacao.nome}</Selo></>}
        </div>
      </div>
    </li>
  );
}
