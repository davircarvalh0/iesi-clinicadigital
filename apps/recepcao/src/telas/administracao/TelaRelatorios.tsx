import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { motivo } from '../../api/cliente';
import { agendamento } from '../../api/servicos';
import type { LinhaRelatorio } from '../../api/tipos';
import { NOME_SITUACAO } from '../../dominio/agenda';
import { chaveDia, dataHora, horaSeg } from '../../dominio/datas';
import { intervaloDoPeriodo, PERIODOS_RELATORIO, textoPeriodo, type PeriodoRelatorio } from '../../dominio/relatorios';
import { Aviso, CabecalhoTela, Campo, Carregando, Selo, Vazio } from '../../ui/componentes';

const pct = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);

/**
 * Relatórios operacionais: ocupação, faltas e cancelamentos por período e profissional.
 * Antes dos números, a conferência dos dados: consulta que já passou e não foi fechada distorce as faltas.
 */
export function TelaRelatorios() {
  const [periodo, setPeriodo] = useState<PeriodoRelatorio>('mes');
  const [personalizado, setPersonalizado] = useState(() => intervaloDoPeriodo('mes'));
  const [profissionalId, setProfissionalId] = useState('');
  const intervalo = periodo === 'personalizado' ? personalizado : intervaloDoPeriodo(periodo);
  const valido = intervalo.de <= intervalo.ate;

  const profissionais = useQuery({ queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal), staleTime: 60_000 });
  const relatorio = useQuery({
    queryKey: ['relatorio', intervalo.de, intervalo.ate, profissionalId],
    queryFn: ({ signal }) => agendamento.relatorio({ ...intervalo, profissionalId: profissionalId || undefined }, signal),
    enabled: valido,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const dados = relatorio.data;

  return (
    <div className="tela">
      <CabecalhoTela titulo="Relatórios" descricao="Ocupação, faltas e cancelamentos por período e profissional, a partir da agenda." />

      <div className="filtros relatorio__filtros">
        <div className="segmentado" role="group" aria-label="Período">
          {(Object.keys(PERIODOS_RELATORIO) as PeriodoRelatorio[]).map((p) => (
            <button key={p} type="button" aria-pressed={periodo === p} className={`segmentado__item ${periodo === p ? 'segmentado__item--ativo' : ''}`}
              onClick={() => { if (p === 'personalizado') setPersonalizado(intervalo); setPeriodo(p); }}>{PERIODOS_RELATORIO[p]}</button>
          ))}
        </div>
        <div className="relatorio__campos">
          {periodo === 'personalizado' && <>
            <Campo rotulo="De"><input type="date" value={personalizado.de} max={personalizado.ate} onChange={(e) => e.target.value && setPersonalizado((a) => ({ ...a, de: e.target.value }))} /></Campo>
            <Campo rotulo="Até" erro={valido ? null : 'A data final vem antes da inicial.'}><input type="date" value={personalizado.ate} min={personalizado.de} onChange={(e) => e.target.value && setPersonalizado((a) => ({ ...a, ate: e.target.value }))} /></Campo>
          </>}
          <Campo rotulo="Profissional">
            <select value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)}>
              <option value="">Todos</option>
              {profissionais.data?.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.ativo ? '' : ' (inativo)'}</option>)}
            </select>
          </Campo>
        </div>
      </div>

      <p className="relatorio__periodo" aria-live="polite">
        {textoPeriodo(intervalo)}
        {dados && <span> · gerado às {horaSeg(dados.geradoEm)}{relatorio.isFetching ? ', atualizando…' : ''}</span>}
      </p>

      {relatorio.isPending && valido && <Carregando texto="Calculando…" />}
      {relatorio.isError && <Aviso tom="perigo">Não foi possível gerar o relatório: {motivo(relatorio.error)}.</Aviso>}

      {dados && <>
        <Conferencia pendentes={dados.pendentesDeFechamento} total={dados.total.aFechar} />

        <section aria-labelledby="titulo-resumo">
          <h2 id="titulo-resumo" className="sr">Resumo do período</h2>
          <div className="numeros-relatorio">
            <Numero titulo="Ocupação" valor={pct(dados.total.taxas.ocupacao)}
              detalhe={`${dados.total.horarios.ocupados} de ${dados.total.horarios.capacidade} horários da grade`} />
            <Numero titulo="Faltas" valor={pct(dados.total.taxas.falta)}
              detalhe={`${dados.total.consultas.falta} de ${dados.total.consultas.concluida + dados.total.consultas.falta} consultas encerradas`} />
            <Numero titulo="Cancelamentos" valor={pct(dados.total.taxas.cancelamento)}
              detalhe={`${dados.total.consultas.cancelada} de ${dados.total.consultas.total} consultas marcadas`} />
          </div>
        </section>

        <section className="bloco bloco--lista" aria-labelledby="titulo-por-profissional">
          <div className="bloco__topo">
            <h2 id="titulo-por-profissional" className="bloco__titulo">Por profissional</h2>
          </div>
          {dados.porProfissional.length === 0
            ? <Vazio titulo="Nada no período">Nenhum profissional com horário ou consulta neste período.</Vazio>
            : (
              <div className="tabela-rolagem">
                <table className="tabela tabela--relatorio">
                  <thead>
                    <tr>
                      <th scope="col">Profissional</th>
                      <th scope="col" className="numeros">Ocupação</th>
                      <th scope="col" className="numeros">Faltas</th>
                      <th scope="col" className="numeros">Cancelamentos</th>
                      <th scope="col" className="numeros">Consultas</th>
                      <th scope="col" className="numeros">A fechar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.porProfissional.map((l) => (
                      <tr key={l.profissionalId}>
                        <td>
                          <strong className="relatorio__nome">{l.profissional}</strong>
                          <span className="tabela__secundario">{l.especialidade}{l.ativo ? '' : ' · inativo'}</span>
                        </td>
                        <Celula rotulo="Ocupação" valor={pct(l.taxas.ocupacao)} detalhe={`${l.horarios.ocupados}/${l.horarios.capacidade} horários`} />
                        <Celula rotulo="Faltas" valor={pct(l.taxas.falta)} detalhe={`${l.consultas.falta}/${encerradas(l)} encerradas`} />
                        <Celula rotulo="Cancelamentos" valor={pct(l.taxas.cancelamento)} detalhe={`${l.consultas.cancelada}/${l.consultas.total} marcadas`} />
                        <td className="numeros" data-rotulo="Consultas">{l.consultas.total}</td>
                        <td className="numeros" data-rotulo="A fechar">{l.aFechar ? <Selo tom="alerta">{l.aFechar}</Selo> : '0'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </section>
      </>}

      <Definicoes />
    </div>
  );
}

const encerradas = (l: LinhaRelatorio) => l.consultas.concluida + l.consultas.falta;

function Numero({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe: string }) {
  return (
    <div className="numero-relatorio">
      <span className="numero-relatorio__titulo">{titulo}</span>
      <span className="numero-relatorio__valor">{valor}</span>
      <span className="numero-relatorio__detalhe">{detalhe}</span>
    </div>
  );
}

function Celula({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe: string }) {
  return (
    <td className="numeros" data-rotulo={rotulo}>
      <span className="relatorio__taxa">{valor}</span>
      <span className="tabela__secundario">{detalhe}</span>
    </td>
  );
}

/** Conferência dos dados da agenda: o que precisa ser fechado antes de confiar nas taxas. */
function Conferencia({ pendentes, total }: { pendentes: { id: string; inicio: string; pacienteNome: string; profissional: string; status: keyof typeof NOME_SITUACAO }[]; total: number }) {
  if (total === 0) {
    return (
      <p className="conferencia conferencia--ok" role="status">
        <CheckCircle2 size={18} aria-hidden="true" />
        <span><strong>Dados conferidos.</strong> Toda consulta que já terminou no período está fechada como concluída, falta ou cancelada.</span>
      </p>
    );
  }
  return (
    <section className="bloco conferencia" aria-labelledby="titulo-conferencia">
      <div className="bloco__cabeca">
        <h2 id="titulo-conferencia" className="bloco__titulo"><ClipboardCheck size={20} aria-hidden="true" /> {total} {total === 1 ? 'consulta a fechar' : 'consultas a fechar'}</h2>
        <p className="bloco__meta">Já terminaram e continuam como agendada ou confirmada. Até serem fechadas como concluída ou falta, a taxa de faltas do período fica incompleta.</p>
      </div>
      <ul className="lista-simples">
        {pendentes.map((p) => (
          <li key={p.id}>
            <strong>{dataHora(p.inicio)}</strong>
            <span>{p.pacienteNome} · {p.profissional}</span>
            <div className="lista-simples__acoes">
              <Selo tom={NOME_SITUACAO[p.status].tom}>{NOME_SITUACAO[p.status].nome}</Selo>
              <Link to={`/agenda?dia=${chaveDia(p.inicio)}`} className="botao botao--quieto botao--pequeno">Abrir o dia</Link>
            </div>
          </li>
        ))}
      </ul>
      {total > pendentes.length && <p className="nota">Mostrando as {pendentes.length} mais antigas.</p>}
    </section>
  );
}

function Definicoes() {
  return (
    <details className="bloco definicoes">
      <summary className="definicoes__resumo">
        <span className="bloco__titulo">Como cada número é calculado</span>
        <Selo tom="alerta">Aguardando conferência da gerência</Selo>
      </summary>
      <dl className="definicoes__lista">
        <dt>Ocupação</dt>
        <dd>Horários da grade com consulta ÷ horários da grade no período. A grade é a mesma da Agenda: a disponibilidade semanal do profissional dividida pela duração da consulta. Conta a consulta agendada, confirmada, concluída ou com falta; a cancelada libera o horário. Consulta marcada fora da disponibilidade não entra. A disponibilidade usada é a atual, porque o sistema não guarda o histórico de escalas.</dd>
        <dt>Faltas</dt>
        <dd>Faltas ÷ consultas encerradas (concluídas + faltas) do período. Consulta ainda não fechada fica de fora até ser registrada.</dd>
        <dt>Cancelamentos</dt>
        <dd>Canceladas ÷ todas as consultas do período, inclusive as canceladas.</dd>
        <dt>Período</dt>
        <dd>Pelo dia de início da consulta, no horário da clínica (Recife), com a data inicial e a final incluídas. Até 366 dias.</dd>
        <dt>A fechar</dt>
        <dd>Consulta que já terminou e continua agendada ou confirmada.</dd>
      </dl>
    </details>
  );
}
