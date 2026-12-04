import { Bell, BellOff, CalendarClock, Check, CircleHelp, Clock, DoorOpen, Link2Off, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { alcanceDe, pode } from '../../app/permissoes';
import { useUsuario } from '../../app/sessao';
import type { Consulta, Lembrete } from '../../api/tipos';
import { fimDaConsulta, podeFazerCheckin, textoDuracao } from '../../dominio/agenda';
import type { EstadoChegada } from './chegadas';
import { dataHora, hora, horaSeg } from '../../dominio/datas';
import { telefone } from '../../dominio/documentos';
import { desconhecido, velho, type Frescor } from '../../dominio/frescor';
import { antecedenciaDeDemonstracao, pendenciaDe, SITUACAO, TEXTO_PENDENCIA } from '../../dominio/lembretes';
import { Avatar, Confirmacao, MenuAcoes, Selo, type ItemMenu } from '../../ui/componentes';
import type { EstadoCancelamento } from './cancelamentos';
import { consultaAtiva, type EstadoSituacao, type NovaSituacao } from './situacao';

interface Props {
  consulta: Consulta;
  lembrete?: Lembrete;
  frescorLembretes: Frescor;
  cancelamento?: EstadoCancelamento;
  situacao?: EstadoSituacao;
  chegada?: EstadoChegada;
  aoRemarcar: () => void;
  aoRegistrarChegada: (chegou: boolean) => void;
  aoCancelar: () => void;
  aoMudarSituacao: (nova: NovaSituacao) => void;
}

export function CartaoConsulta({ consulta: c, lembrete, frescorLembretes, cancelamento, situacao, chegada, aoRemarcar, aoRegistrarChegada, aoCancelar, aoMudarSituacao }: Props) {
  const [confirmando, setConfirmando] = useState<'cancelar' | 'concluida' | 'falta' | null>(null);
  const cancelada = c.status === 'cancelada';
  const ativa = consultaAtiva(c);
  const jaComecou = new Date(c.inicio) <= new Date();
  const semLeitura = desconhecido(frescorLembretes);
  const pendencia = semLeitura ? null : pendenciaDe(c, lembrete);
  const usuario = useUsuario();
  const alcanceChegada = alcanceDe(usuario, 'consulta.registrarChegada');
  const podeRegistrarChegada = alcanceChegada === 'equipe' || (alcanceChegada === 'proprios' && c.profissionalId === usuario.profissionalId);
  const travado = cancelamento?.fase === 'enviando' || cancelamento?.fase === 'incerto'
    || situacao?.fase === 'enviando' || situacao?.fase === 'incerto' || chegada?.fase === 'enviando';

  const ocupado = (texto: string, normal: string) => (chegada?.fase === 'enviando' ? texto : normal);
  // Uma ação à mostra, na ordem do balcão; as demais vão para o menu ⋯.
  // Cada ação só aparece para quem a matriz de acesso permite (app/permissoes.ts).
  const podeConfirmar = pode(usuario, 'consulta.confirmar');
  const podeRegistrarAtendimento = pode(usuario, 'consulta.registrarAtendimento');
  const principal = !ativa ? null
    : podeRegistrarChegada && podeFazerCheckin(c) ? { texto: ocupado('Registrando…', 'Chegou'), icone: <DoorOpen size={16} aria-hidden="true" />, acao: () => aoRegistrarChegada(true) }
    : c.status === 'agendada' && !jaComecou && !c.chegadaEm && podeConfirmar ? { texto: 'Confirmar', icone: <Check size={16} aria-hidden="true" />, acao: () => aoMudarSituacao('confirmada') }
    : jaComecou && podeRegistrarAtendimento ? { texto: 'Concluída', icone: <Check size={16} aria-hidden="true" />, acao: () => setConfirmando('concluida') }
    : null;
  const itens: ItemMenu[] = !ativa ? [] : [
    ...(pode(usuario, 'consulta.remarcar') ? [{ texto: 'Remarcar', icone: <CalendarClock size={16} aria-hidden="true" />, aoEscolher: aoRemarcar, desabilitado: travado }] : []),
    ...(podeRegistrarChegada && c.chegadaEm ? [{ texto: 'Desfazer chegada', icone: <Undo2 size={16} aria-hidden="true" />, aoEscolher: () => aoRegistrarChegada(false), desabilitado: travado }] : []),
    ...(c.status === 'agendada' && !jaComecou && !c.chegadaEm && podeConfirmar && principal?.texto !== 'Confirmar'
      ? [{ texto: 'Confirmar', icone: <Check size={16} aria-hidden="true" />, aoEscolher: () => aoMudarSituacao('confirmada'), desabilitado: travado }] : []),
    ...(jaComecou && podeRegistrarAtendimento && principal?.texto !== 'Concluída'
      ? [{ texto: 'Concluída', icone: <Check size={16} aria-hidden="true" />, aoEscolher: () => setConfirmando('concluida'), desabilitado: travado }] : []),
    ...(jaComecou && !c.chegadaEm && podeRegistrarAtendimento ? [{ texto: 'Faltou', icone: <X size={16} aria-hidden="true" />, aoEscolher: () => setConfirmando('falta'), perigo: true, desabilitado: travado }] : []),
    ...(pode(usuario, 'consulta.cancelar') ? [{ texto: cancelamento?.fase === 'enviando' ? 'Cancelando…' : 'Cancelar consulta', icone: <X size={16} aria-hidden="true" />, aoEscolher: () => setConfirmando('cancelar'), perigo: true, desabilitado: travado }] : []),
  ];

  return (
    <li className={`horario ${cancelada ? 'horario--cancelado' : ''}`} aria-busy={cancelamento?.fase === 'enviando' || situacao?.fase === 'enviando'}>
      <div className="horario__tempo">
        <time className="horario__hora" dateTime={c.inicio}>{hora(c.inicio)}</time>
        <span className="horario__duracao" title={`Até ${hora(fimDaConsulta(c))}`}>{textoDuracao(c.duracaoMinutos ?? 30)}</span>
      </div>
      <Avatar nome={c.pacienteNome} />
      <article className="consulta">
        <div className="consulta__principal">
          <h3 className="consulta__paciente">
            {c.idPaciente ? <Link to={`/pacientes/${c.idPaciente}`}>{c.pacienteNome}</Link> : c.pacienteNome}
          </h3>
          <p className="consulta__detalhes">
            {c.profissional} · {c.especialidade} <span className="sr">, telefone {telefone(c.pacienteTelefone)}</span>
          </p>
          <div className="consulta__selos">
            <SeloLembrete lembrete={lembrete} frescor={frescorLembretes} cancelada={cancelada} />
            {pendencia && <Selo tom="alerta"><Clock size={13} aria-hidden="true" /> Sincronização pendente</Selo>}
            {c.vinculoPacientePendente && <Selo tom="alerta" titulo="O Cadastro ainda não vinculou esta consulta a um paciente"><Link2Off size={13} aria-hidden="true" /> Vínculo com o Cadastro pendente</Selo>}
            {!semLeitura && antecedenciaDeDemonstracao(lembrete?.antecedenciaMinutos) && (
              <Selo tom="marca">Demonstração: lembrete {lembrete!.antecedenciaMinutos} min antes</Selo>
            )}
          </div>
          {pendencia && <p className="consulta__nota">{TEXTO_PENDENCIA[pendencia]}</p>}
          {!semLeitura && lembrete?.motivoFalha && (
            <p className="consulta__nota consulta__nota--falha">
              {lembrete.motivoFalha}{lembrete.tentativas > 0 && ` (${lembrete.tentativas} tentativa${lembrete.tentativas > 1 ? 's' : ''})`}
            </p>
          )}
          <ResultadoCancelamento estado={cancelamento} />
          <ResultadoSituacao estado={situacao} />
          {chegada?.fase === 'erro' && <p className="consulta__resultado consulta__resultado--erro" role="alert">{chegada.mensagem}</p>}
        </div>

        <div className="consulta__situacao">
          {cancelada && <Selo tom="perigo">Cancelada</Selo>}
          {c.status === 'agendada' && !c.chegadaEm && <Selo tom="info">Agendada</Selo>}
          {c.chegadaEm && ativa && <Selo tom="ok" titulo={`Chegou às ${hora(c.chegadaEm)}`}>Chegou {hora(c.chegadaEm)}</Selo>}
          {c.status === 'confirmada' && !c.chegadaEm && <Selo tom="ok">Confirmada</Selo>}
          {c.status === 'concluida' && <Selo>Concluída</Selo>}
          {c.status === 'falta' && <Selo tom="alerta">Faltou</Selo>}
        </div>

        <div className="consulta__acoes">
          {principal && (
            <button type="button" className="botao botao--secundario botao--pequeno" onClick={principal.acao} disabled={travado}>
              {principal.icone} {principal.texto}
            </button>
          )}
          {ativa && itens.length > 0 && <MenuAcoes rotulo={`Mais ações para ${c.pacienteNome}`} itens={itens} />}
        </div>
      </article>

      {confirmando === 'cancelar' && (
        <Confirmacao
          titulo="Cancelar consulta?"
          confirmar="Cancelar consulta"
          perigo
          aoFechar={() => setConfirmando(null)}
          aoConfirmar={() => { setConfirmando(null); aoCancelar(); }}
        >
          <p><strong>{c.pacienteNome}</strong> com {c.profissional}, {dataHora(c.inicio)}.</p>
          <p>O lembrete programado será cancelado quando a Notificação receber o aviso. Se ele já tiver sido enviado, continua registrado.</p>
        </Confirmacao>
      )}
      {confirmando === 'concluida' && (
        <Confirmacao
          titulo="Marcar consulta como concluída?"
          confirmar="Marcar como concluída"
          aoFechar={() => setConfirmando(null)}
          aoConfirmar={() => { setConfirmando(null); aoMudarSituacao('concluida'); }}
        >
          <p><strong>{c.pacienteNome}</strong> com {c.profissional}, {dataHora(c.inicio)}.</p>
          <p>Depois de concluída, a consulta não pode mais ser remarcada ou cancelada pela tela.</p>
        </Confirmacao>
      )}
      {confirmando === 'falta' && (
        <Confirmacao
          titulo="Registrar falta do paciente?"
          confirmar="Registrar falta"
          perigo
          aoFechar={() => setConfirmando(null)}
          aoConfirmar={() => { setConfirmando(null); aoMudarSituacao('falta'); }}
        >
          <p><strong>{c.pacienteNome}</strong> com {c.profissional}, {dataHora(c.inicio)}.</p>
          <p>Depois de registrada, a falta não pode mais ser desfeita pela tela.</p>
        </Confirmacao>
      )}
    </li>
  );
}

function SeloLembrete({ lembrete, frescor, cancelada }: { lembrete?: Lembrete; frescor: Frescor; cancelada: boolean }) {
  if (cancelada && (frescor === 'carregando' || frescor === 'indisponivel')) return null;
  if (frescor === 'carregando') return <Selo><CircleHelp size={13} aria-hidden="true" /> Consultando lembrete…</Selo>;
  if (frescor === 'indisponivel') return <Selo titulo="A Notificação não respondeu"><CircleHelp size={13} aria-hidden="true" /> Lembrete: situação desconhecida</Selo>;
  if (!lembrete) return cancelada ? null : <Selo><BellOff size={13} aria-hidden="true" /> Sem lembrete ainda</Selo>;
  const s = SITUACAO[lembrete.status];
  const antigo = velho(frescor);
  const texto = lembrete.status === 'programado' ? `Lembrete ${dataHora(lembrete.enviarEm)}` : s.nome;
  return (
    <Selo tom={antigo ? 'neutro' : s.tom} titulo={antigo ? 'Último dado conhecido; a Notificação não está respondendo' : s.descricao}>
      {lembrete.status === 'cancelado' ? <BellOff size={13} aria-hidden="true" /> : <Bell size={13} aria-hidden="true" />}
      {texto}{antigo && ' (pode estar desatualizado)'}
    </Selo>
  );
}

function ResultadoCancelamento({ estado }: { estado?: EstadoCancelamento }) {
  if (!estado || estado.fase === 'enviando') return null;
  if (estado.fase === 'confirmado') {
    return <p className="consulta__resultado consulta__resultado--ok" role="status">Cancelamento confirmado às {horaSeg(estado.em)}{estado.observacao && ` (${estado.observacao})`}.</p>;
  }
  if (estado.fase === 'recusado') return <p className="consulta__resultado consulta__resultado--erro" role="alert">{estado.mensagem}</p>;
  return (
    <p className="consulta__resultado consulta__resultado--alerta" role="alert">
      O Agendamento não respondeu. Ainda não dá para saber se a consulta foi cancelada. A tela confere sozinha na próxima atualização; não repita o pedido.
    </p>
  );
}

function ResultadoSituacao({ estado }: { estado?: EstadoSituacao }) {
  if (!estado || estado.fase === 'enviando') return null;
  if (estado.fase === 'confirmado') return <p className="consulta__resultado consulta__resultado--ok" role="status">Situação atualizada.</p>;
  if (estado.fase === 'recusado') return <p className="consulta__resultado consulta__resultado--erro" role="alert">{estado.mensagem}</p>;
  return (
    <p className="consulta__resultado consulta__resultado--alerta" role="alert">
      O Agendamento não respondeu. Ainda não dá para saber se a situação mudou. A tela confere sozinha na próxima atualização; não repita o pedido.
    </p>
  );
}
