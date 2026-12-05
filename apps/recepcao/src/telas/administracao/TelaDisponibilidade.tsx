import { useQueries, useQuery } from '@tanstack/react-query';
import { CalendarX2, Clock } from 'lucide-react';
import { useState } from 'react';
import { motivo } from '../../api/cliente';
import { agendamento } from '../../api/servicos';
import type { Disponibilidade, Profissional } from '../../api/tipos';
import { textoDuracao } from '../../dominio/agenda';
import { resumoDaSemana } from '../../dominio/escala';
import { Avatar, Aviso, CabecalhoTela, Carregando, Selo, Vazio } from '../../ui/componentes';
import { GavetaDisponibilidade } from './GavetaDisponibilidade';

const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
/** Semana na ordem da clínica: segunda primeiro. */
const ORDEM = [1, 2, 3, 4, 5, 6, 0];

/**
 * Disponibilidade: a escala semanal de cada profissional num lugar só, para quem administra.
 * A edição é a mesma de Equipe e acessos (GavetaDisponibilidade, US-26).
 */
export function TelaDisponibilidade() {
  const profissionais = useQuery({ queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal) });
  const lista = [...(profissionais.data ?? [])].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const disponibilidades = useQueries({
    queries: lista.map((p) => ({
      queryKey: ['disponibilidade', p.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => agendamento.disponibilidade(p.id, signal),
    })),
  });
  const [editando, setEditando] = useState<Profissional | null>(null);
  const semHorario = lista.filter((p, i) => p.ativo && disponibilidades[i]?.data?.intervalos.length === 0).length;

  return (
    <div className="tela">
      <CabecalhoTela titulo="Disponibilidade" descricao="Horários de atendimento de cada profissional na semana. A agenda só oferece horário livre dentro destes intervalos." />
      {profissionais.isPending && <Carregando />}
      {profissionais.isError && <Aviso tom="perigo">Não foi possível carregar os profissionais: {motivo(profissionais.error)}.</Aviso>}
      {semHorario > 0 && (
        <Aviso tom="alerta">{semHorario === 1 ? '1 profissional atendendo está' : `${semHorario} profissionais atendendo estão`} sem nenhum horário: a agenda não oferece vaga para {semHorario === 1 ? 'ele' : 'eles'}.</Aviso>
      )}
      {profissionais.data?.length === 0 && <Vazio titulo="Nenhum profissional cadastrado">Cadastre profissionais em Equipe e acessos para definir os horários.</Vazio>}

      <ul className="escalas">
        {lista.map((p, i) => (
          <CartaoEscala key={p.id} profissional={p} leitura={disponibilidades[i]} aoEditar={() => setEditando(p)} />
        ))}
      </ul>

      {editando && <GavetaDisponibilidade profissional={editando} aoFechar={() => setEditando(null)} />}
    </div>
  );
}

function CartaoEscala({ profissional: p, leitura, aoEditar }: {
  profissional: Profissional;
  leitura: { data?: Disponibilidade; isPending: boolean; isError: boolean; error: unknown } | undefined;
  aoEditar: () => void;
}) {
  const disp = leitura?.data;
  const resumo = disp ? resumoDaSemana(disp.intervalos, disp.duracaoConsultaMinutos) : null;
  return (
    <li className={`escala ${p.ativo ? '' : 'escala--inativa'}`}>
      <div className="escala__topo">
        <Avatar nome={p.nome} />
        <div className="escala__quem">
          <strong>{p.nome}</strong>
          <span>{p.especialidade} · consultas de {textoDuracao(p.duracaoConsultaMinutos)}</span>
        </div>
        {!p.ativo && <Selo>Inativo</Selo>}
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={aoEditar}>
          <Clock size={16} aria-hidden="true" /> Editar horários<span className="sr"> de {p.nome}</span>
        </button>
      </div>
      {leitura?.isPending && <Carregando texto="Carregando horários…" />}
      {leitura?.isError && <Aviso tom="perigo">Não foi possível carregar os horários: {motivo(leitura.error)}.</Aviso>}
      {disp && resumo && (
        <>
          {disp.intervalos.length === 0
            ? <p className="escala__vazia"><CalendarX2 size={16} aria-hidden="true" /> Sem horário de atendimento cadastrado.</p>
            : (
              <ol className="escala__semana" aria-label={`Semana de ${p.nome}`}>
                {ORDEM.map((dia) => {
                  const doDia = resumo.porDia[dia];
                  return (
                    <li key={dia} className={`escala__dia ${doDia.length ? '' : 'escala__dia--folga'}`}>
                      <span className="escala__nome-dia">{DIAS_CURTOS[dia]}</span>
                      {doDia.length
                        ? doDia.map((it) => <span key={`${it.inicio}-${it.fim}`} className="escala__faixa">{it.inicio}–{it.fim}</span>)
                        : <span className="escala__folga" aria-label="Sem atendimento">—</span>}
                    </li>
                  );
                })}
              </ol>
            )}
          {disp.intervalos.length > 0 && (
            <p className="escala__total">{textoDuracao(resumo.minutos)} por semana · {resumo.horarios} {resumo.horarios === 1 ? 'horário de consulta' : 'horários de consulta'}</p>
          )}
        </>
      )}
    </li>
  );
}
