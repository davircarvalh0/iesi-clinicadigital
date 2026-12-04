import { Link } from 'react-router';
import type { Consulta, GradeAgenda, HorarioDaGrade, PedidoEspera } from '../../api/tipos';
import { doProfissional, pedidoCompativel, turnoDe, TURNOS, type FiltroAgenda, type Turno } from '../../dominio/agenda';
import { hoje, hora } from '../../dominio/datas';
import { velho, type Frescor } from '../../dominio/frescor';
import { Aviso, Carregando, Selo } from '../../ui/componentes';

interface Props {
  grade: GradeAgenda | undefined;
  frescor: Frescor;
  dia: string;
  filtro: Pick<FiltroAgenda, 'profissionalId' | 'especialidade'>;
  /** Na visão do turno, só os horários dele. */
  turno?: Turno;
  consultasPorId: Map<string, Consulta>;
  /** Pedidos aguardando na fila de espera; a grade avisa quem aceitaria um horário livre do profissional. */
  fila?: PedidoEspera[];
  podeEscolher: (profissionalId: string) => boolean;
  aoEscolher: (profissionalId: string, inicio: string) => void;
}

const MOTIVO = { passado: 'Horário já começou', inativo: 'Profissional inativo' } as const;

/** Onde ainda cabe atendimento: a grade de cada profissional no dia, a partir da disponibilidade cadastrada. */
export function GradeHorarios({ grade, frescor, dia, filtro, turno, consultasPorId, fila, podeEscolher, aoEscolher }: Props) {
  if (!grade) {
    return frescor === 'indisponivel'
      ? <Aviso tom="alerta">Não foi possível carregar os horários livres. A agenda abaixo continua valendo.</Aviso>
      : <Carregando texto="Carregando horários…" />;
  }
  const linhas = grade.profissionais
    .filter((p) => doProfissional({ profissionalId: p.profissionalId, especialidade: p.especialidade }, filtro))
    .map((p) => {
      const doDia = p.dias.find((d) => d.data === dia);
      const horarios = (doDia?.horarios ?? []).filter((h) => !turno || turnoDe(h.inicio) === turno);
      const naFila = (fila ?? []).filter((x) => pedidoCompativel(x, { id: p.profissionalId, especialidade: p.especialidade }, dia)).length;
      return { p, faixas: doDia?.faixas ?? [], horarios, naFila };
    });
  const livres = linhas.reduce((n, l) => n + l.horarios.filter((h) => h.estado === 'livre').length, 0);

  return (
    <section className="grade-agenda" aria-labelledby="titulo-grade">
      <header className="grade-agenda__topo">
        <h3 id="titulo-grade" className="grade-agenda__titulo">Horários{turno && ` da ${TURNOS[turno].nome.toLowerCase()}`}</h3>
        <p className="grade-agenda__resumo">
          {livres ? `${livres} livre${livres > 1 ? 's' : ''}${dia === hoje() ? ' hoje' : ''}` : 'Nenhum horário livre'}
          {velho(frescor) && ' (última leitura; pode estar desatualizada)'}
        </p>
      </header>

      {linhas.length === 0 && <p className="nota">Nenhum profissional neste filtro.</p>}
      <ul className="grade-agenda__linhas">
        {linhas.map(({ p, faixas, horarios, naFila }) => (
          <li key={p.profissionalId} className="grade-linha">
            <div className="grade-linha__quem">
              <span className="grade-linha__nome">{p.profissional}</span>
              <span className="grade-linha__especialidade">{p.especialidade}</span>
              <span className="grade-linha__detalhe">
                {p.duracaoConsultaMinutos} min
                {faixas.length > 0 && <> · {faixas.map((f) => `${f.inicio}–${f.fim}`).join(', ')}</>}
              </span>
              {!p.ativo && <Selo tom="neutro">Inativo</Selo>}
              {naFila > 0 && horarios.some((h) => h.estado === 'livre') && (
                <Link to="/fila-espera" className="grade-linha__fila" title="Ao clicar num horário livre, a nova consulta mostra esses pacientes">
                  {naFila} na fila de espera
                </Link>
              )}
            </div>
            {horarios.length === 0
              ? <p className="grade-linha__vazio">{faixas.length ? 'Sem horários neste turno' : 'Sem atendimento neste dia'}</p>
              : (
                <ol className="grade-linha__horarios">
                  {horarios.map((h) => (
                    <li key={h.inicio}><ChipHorario h={h} consultasPorId={consultasPorId} aoEscolher={podeEscolher(p.profissionalId) ? () => aoEscolher(p.profissionalId, h.inicio) : undefined} /></li>
                  ))}
                </ol>
              )}
          </li>
        ))}
      </ul>
      <ul className="legenda" aria-label="Legenda">
        <li><span className="legenda__marca legenda__marca--livre" /> Livre</li>
        <li><span className="legenda__marca legenda__marca--ocupado" /> Ocupado</li>
        <li><span className="legenda__marca legenda__marca--bloqueado" /> Bloqueado</li>
      </ul>
    </section>
  );
}

function ChipHorario({ h, consultasPorId, aoEscolher }: { h: HorarioDaGrade; consultasPorId: Map<string, Consulta>; aoEscolher?: () => void }) {
  if (h.estado === 'livre') {
    if (!aoEscolher) return <span className="horario-grade horario-grade--livre">{hora(h.inicio)}<span className="visualmente-oculto"> livre</span></span>;
    return (
      <button type="button" className="horario-grade horario-grade--livre" onClick={aoEscolher} title={`Livre: agendar às ${hora(h.inicio)}`}>
        {hora(h.inicio)}
      </button>
    );
  }
  if (h.estado === 'ocupado') {
    const nomes = (h.consultas ?? []).map((id) => consultasPorId.get(id)?.pacienteNome).filter(Boolean);
    return (
      <span className="horario-grade horario-grade--ocupado" title={`Ocupado${nomes.length ? `: ${nomes.join(', ')}` : ''}`}>
        {hora(h.inicio)}<span className="visualmente-oculto"> ocupado</span>
      </span>
    );
  }
  return (
    <span className="horario-grade horario-grade--bloqueado" title={h.motivo ? MOTIVO[h.motivo] : 'Bloqueado'}>
      {hora(h.inicio)}<span className="visualmente-oculto"> bloqueado</span>
    </span>
  );
}
