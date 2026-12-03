import { Bell, BellOff, CircleHelp } from 'lucide-react';
import type { Consulta, GradeAgenda, Lembrete } from '../../api/tipos';
import { doProfissional, fimDaConsulta, NOME_SITUACAO, textoDuracao, type FiltroAgenda } from '../../dominio/agenda';
import { diaDaSemanaCurto, diaDoMes, hoje, hora } from '../../dominio/datas';
import { desconhecido, type Frescor } from '../../dominio/frescor';
import { SITUACAO } from '../../dominio/lembretes';

interface Props {
  semana: string[];
  porDia: Map<string, Consulta[]>;
  lembretePorConsulta: Map<string, Lembrete>;
  frescorLembretes: Frescor;
  grade: GradeAgenda | undefined;
  filtro: FiltroAgenda;
  aoAbrirDia: (dia: string) => void;
}

/** Semana inteira lado a lado. As ações (remarcar, cancelar, confirmar) ficam no dia: clicar numa consulta abre o dia dela. */
export function VisaoSemana({ semana, porDia, lembretePorConsulta, frescorLembretes, grade, filtro, aoAbrirDia }: Props) {
  const doFiltro = grade?.profissionais.filter((p) => doProfissional({ profissionalId: p.profissionalId, especialidade: p.especialidade }, filtro));
  const vagas = (dia: string): string => {
    if (!doFiltro) return '…';
    const dias = doFiltro.map((p) => p.dias.find((d) => d.data === dia));
    if (!dias.some((d) => d?.faixas.length)) return 'sem atendimento';
    if (dia < hoje()) return 'encerrado';
    const livres = dias.reduce((n, d) => n + (d?.totais.livre ?? 0), 0);
    return livres ? `${livres} livre${livres > 1 ? 's' : ''}` : 'sem vagas';
  };

  return (
    <ol className="semana-grade" aria-label="Consultas da semana">
      {semana.map((dia) => {
        const lista = porDia.get(dia) ?? [];
        return (
          <li key={dia} className={`semana-grade__dia ${dia === hoje() ? 'semana-grade__dia--hoje' : ''} ${dia < hoje() ? 'semana-grade__dia--passado' : ''}`}>
            <button type="button" className="semana-grade__topo" onClick={() => aoAbrirDia(dia)} aria-label={`Abrir o dia ${diaDoMes(dia)}`}>
              <span className="semana-grade__semana">{diaDaSemanaCurto(dia)}</span>
              <span className="semana-grade__numero">{diaDoMes(dia)}</span>
              <span className="semana-grade__livres">{vagas(dia)}</span>
            </button>
            {lista.length === 0
              ? <p className="semana-grade__vazio">Nenhuma consulta</p>
              : (
                <ul className="semana-grade__consultas">
                  {lista.map((c) => (
                    <li key={c.id}>
                      <button type="button" className={`mini-consulta mini-consulta--${c.status}`} onClick={() => aoAbrirDia(dia)}>
                        <span className="mini-consulta__hora">
                          {hora(c.inicio)}–{hora(fimDaConsulta(c))} <span className="mini-consulta__duracao">{textoDuracao(c.duracaoMinutos ?? 30)}</span>
                        </span>
                        <span className="mini-consulta__paciente">{c.pacienteNome}</span>
                        <span className="mini-consulta__prof">{c.profissional}</span>
                        <span className="mini-consulta__selos">
                          <span className={`selo selo--${NOME_SITUACAO[c.status].tom}`}>{NOME_SITUACAO[c.status].nome}</span>
                          <LembreteCurto lembrete={lembretePorConsulta.get(c.id)} frescor={frescorLembretes} cancelada={c.status === 'cancelada'} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </li>
        );
      })}
    </ol>
  );
}

function LembreteCurto({ lembrete, frescor, cancelada }: { lembrete?: Lembrete; frescor: Frescor; cancelada: boolean }) {
  if (desconhecido(frescor)) return cancelada ? null : <span className="mini-consulta__lembrete" title="Situação do lembrete desconhecida"><CircleHelp size={12} aria-hidden="true" /> Lembrete: ?</span>;
  if (!lembrete) return cancelada ? null : <span className="mini-consulta__lembrete"><BellOff size={12} aria-hidden="true" /> Sem lembrete</span>;
  const s = SITUACAO[lembrete.status];
  return (
    <span className={`mini-consulta__lembrete mini-consulta__lembrete--${s.tom}`} title={s.descricao}>
      {lembrete.status === 'cancelado' ? <BellOff size={12} aria-hidden="true" /> : <Bell size={12} aria-hidden="true" />} {s.nome}
    </span>
  );
}
