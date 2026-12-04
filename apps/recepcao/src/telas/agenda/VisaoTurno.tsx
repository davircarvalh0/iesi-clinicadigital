import { Clock } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAgora } from '../../app/leitura';
import type { Consulta } from '../../api/tipos';
import { emQuantoTempo, GRUPOS_TURNO, resumoDoTurno, turnoDe, TURNOS, type GrupoTurno, type Turno } from '../../dominio/agenda';
import { hoje, hora } from '../../dominio/datas';
import { Vazio } from '../../ui/componentes';

interface Props {
  dia: string;
  /** Já filtradas por profissional e especialidade. */
  consultas: Consulta[];
  carregado: boolean;
  cartao: (c: Consulta) => ReactNode;
  /** Grade de horários do turno (onde ainda cabe atendimento). */
  grade: (turno: Turno) => ReactNode;
}

const VAZIO: Record<GrupoTurno, string> = {
  proximas: 'Nenhuma consulta por vir neste turno.',
  naRecepcao: 'Ninguém aguardando na recepção.',
  aConfirmar: 'Todas as próximas consultas já estão confirmadas.',
  naoChegaram: 'Nenhum paciente atrasado.',
  canceladas: 'Nenhum cancelamento neste turno.',
  faltas: 'Nenhuma falta neste turno.',
};

/** Visão do turno para a recepção: o que vem a seguir e o que pede ação agora. */
export function VisaoTurno({ dia, consultas, carregado, cartao, grade }: Props) {
  const agora = useAgora(30_000);
  const [turno, setTurno] = useState<Turno>(() => (dia === hoje() ? turnoDe(Date.now()) : 'manha'));
  const [grupo, setGrupo] = useState<GrupoTurno>('proximas');
  const resumo = resumoDoTurno(consultas, dia, turno, agora);
  const proxima = resumo.proximas[0];
  const lista = resumo[grupo];
  const info = GRUPOS_TURNO.find((g) => g.id === grupo)!;

  return (
    <div className="turno">
      <div className="segmentado" role="group" aria-label="Turno">
        {(Object.keys(TURNOS) as Turno[]).map((t) => (
          <button key={t} type="button" aria-pressed={turno === t} className={`segmentado__item ${turno === t ? 'segmentado__item--ativo' : ''}`} onClick={() => setTurno(t)}>
            {TURNOS[t].nome}{dia === hoje() && turnoDe(agora) === t && ' (agora)'}
          </button>
        ))}
      </div>

      {carregado && proxima && (
        <p className="turno__proxima" role="status">
          <Clock size={18} aria-hidden="true" />
          <span>Próxima: <strong>{hora(proxima.inicio)}</strong>, {proxima.pacienteNome} com {proxima.profissional}</span>
          <span className="turno__quando">{emQuantoTempo(proxima.inicio, agora)}</span>
        </p>
      )}

      <div className="indicadores" role="group" aria-label="Situação do turno">
        {GRUPOS_TURNO.map((g) => (
          <button key={g.id} type="button" aria-pressed={grupo === g.id}
            className={`indicador indicador--${g.tom} ${grupo === g.id ? 'indicador--ativo' : ''}`} onClick={() => setGrupo(g.id)}>
            <span className="indicador__numero">{carregado ? resumo[g.id].length : '…'}</span>
            <span className="indicador__nome">{g.nome}</span>
          </button>
        ))}
      </div>

      <section className="dia-escolhido" aria-labelledby="titulo-grupo">
        <header>
          <h2 id="titulo-grupo" className="dia-escolhido__titulo">{info.nome}</h2>
          <p className="dia-escolhido__resumo">{info.descricao}</p>
        </header>
        {carregado && lista.length === 0 && <Vazio titulo={VAZIO[grupo]} />}
        {lista.length > 0 && <ol className="horarios">{lista.map((c) => cartao(c))}</ol>}
      </section>

      {grade(turno)}
    </div>
  );
}
