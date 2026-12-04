import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useLeitura } from '../../app/leitura';
import { alcanceDe, TELAS } from '../../app/permissoes';
import { useUsuario } from '../../app/sessao';
import { agendamento, notificacao } from '../../api/servicos';
import type { Consulta, Lembrete, StatusConsulta } from '../../api/tipos';
import {
  doProfissional, escreverEstadoAgenda, filtrarConsultas, filtroAtivo, lerEstadoAgenda, SITUACOES_CONSULTA,
  type EstadoAgenda, type FiltroAgenda, type Turno,
} from '../../dominio/agenda';
import {
  chaveDia, dataCurta, diaDaSemanaCurto, diaDoMes, diaPorExtenso, hoje, hora, inicioDaSemana, nomeDoDia, saudacao, somarDias,
} from '../../dominio/datas';
import { desconhecido } from '../../dominio/frescor';
import { pendenciaDe } from '../../dominio/lembretes';
import { Atualizacao, Aviso, CabecalhoTela, Carregando, Vazio } from '../../ui/componentes';
import { CartaoConsulta } from './CartaoConsulta';
import { useCancelamentos } from './cancelamentos';
import { useChegadas } from './chegadas';
import { DialogoRemarcar } from './DialogoRemarcar';
import { FiltrosAgenda } from './FiltrosAgenda';
import { GavetaNovaConsulta } from './GavetaNovaConsulta';
import { GradeHorarios } from './GradeHorarios';
import { useMudancasSituacao } from './situacao';
import { VisaoSemana } from './VisaoSemana';
import { VisaoTurno } from './VisaoTurno';

const INTERVALO_MS = 3000;
const INTERVALO_GRADE_MS = 10_000;

type NovaConsulta = { dia: string; sugestao?: { profissionalId: string; horario: string } };

export function TelaAgenda() {
  const usuario = useUsuario();
  const alcanceAgendamento = alcanceDe(usuario, 'consulta.agendar');
  const podeAgendar = alcanceAgendamento === 'equipe' || (alcanceAgendamento === 'proprios' && !!usuario.profissionalId);
  const podeAcessarFila = TELAS.filaEspera(usuario);
  const cliente = useQueryClient();
  const [parametros, setParametros] = useSearchParams();
  const estado = lerEstadoAgenda(parametros);
  const { visao, dia } = estado;
  const filtro: FiltroAgenda = { profissionalId: estado.profissionalId, especialidade: estado.especialidade, situacoes: estado.situacoes };
  const mudar = (parcial: Partial<EstadoAgenda>) => setParametros(escreverEstadoAgenda({ ...estado, ...parcial }), { replace: true });
  const escolherDia = (novo: string) => mudar({ dia: novo });

  const consultas = useLeitura(['consultas'], agendamento.consultas, { intervaloMs: INTERVALO_MS });
  const lembretes = useLeitura(['lembretes'], notificacao.lembretes, { intervaloMs: INTERVALO_MS });
  const profissionais = useQuery({ queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal), staleTime: 60_000 });
  const inicioGrade = visao === 'semana' ? inicioDaSemana(dia) : dia;
  const diasGrade = visao === 'semana' ? 7 : 1;
  const grade = useLeitura(['grade', inicioGrade, diasGrade], (s) => agendamento.grade(inicioGrade, diasGrade, s), { intervaloMs: INTERVALO_GRADE_MS });

  const [nova, setNova] = useState<NovaConsulta | null>(null);
  const [remarcando, setRemarcando] = useState<Consulta | null>(null);
  const cancelamentos = useCancelamentos(consultas.data, consultas.dataUpdatedAt);
  const situacoes = useMudancasSituacao(consultas.data, consultas.dataUpdatedAt);
  const chegadas = useChegadas();
  const fila = useLeitura(['fila-espera'], agendamento.fila, { intervaloMs: INTERVALO_GRADE_MS, ativo: podeAcessarFila });

  const atualizarTudo = () => Promise.all([
    cliente.invalidateQueries({ queryKey: ['consultas'] }),
    cliente.invalidateQueries({ queryKey: ['lembretes'] }),
    cliente.invalidateQueries({ queryKey: ['grade'] }),
    cliente.invalidateQueries({ queryKey: ['fila-espera'] }),
    cliente.invalidateQueries({ queryKey: ['integracao'] }),
  ]);

  const lembretePorConsulta = useMemo(() => {
    const mapa = new Map<string, Lembrete>();
    for (const l of lembretes.data ?? []) mapa.set(l.idConsulta, l);
    return mapa;
  }, [lembretes.data]);

  const consultaPorId = useMemo(() => new Map((consultas.data ?? []).map((c) => [c.id, c])), [consultas.data]);

  // Profissional e especialidade valem para tudo; a situação filtra só as listas de consultas.
  const doFiltroProfissional = useMemo(() => (consultas.data ?? []).filter((c) => doProfissional(c, filtro)), [consultas.data, filtro.profissionalId, filtro.especialidade]);
  const porDia = useMemo(() => agruparPorDia(filtrarConsultas(consultas.data ?? [], filtro)), [consultas.data, filtro.profissionalId, filtro.especialidade, filtro.situacoes.join()]);

  const semana = Array.from({ length: 7 }, (_, i) => somarDias(inicioDaSemana(dia), i));
  const periodo = visao === 'semana' ? semana : [dia];
  const contagem = consultas.data ? contarSituacoes(doFiltroProfissional.filter((c) => periodo.includes(chaveDia(c.inicio)))) : null;
  const doDia = porDia.get(dia) ?? [];
  const ativasDoDia = doDia.filter((c) => c.status !== 'cancelada');
  const lembretesConhecidos = !desconhecido(lembretes.frescor);
  const pendencias = lembretesConhecidos ? doDia.filter((c) => pendenciaDe(c, lembretePorConsulta.get(c.id))).length : 0;

  const abrirNova = (sugestao?: NovaConsulta['sugestao'], diaSugerido = dia) => setNova({ dia: diaSugerido >= hoje() ? diaSugerido : hoje(), sugestao });
  const escolherHorario = (profissionalId: string, inicio: string) => abrirNova({ profissionalId, horario: hora(inicio) }, chaveDia(inicio));

  const cartao = (c: Consulta) => (
    <CartaoConsulta
      key={c.id}
      consulta={c}
      lembrete={lembretePorConsulta.get(c.id)}
      frescorLembretes={lembretes.frescor}
      cancelamento={cancelamentos.estado(c)}
      situacao={situacoes.estado(c)}
      chegada={chegadas.estado(c)}
      aoRemarcar={() => setRemarcando(c)}
      aoRegistrarChegada={(chegou) => chegadas.registrar(c, chegou, atualizarTudo)}
      aoCancelar={() => cancelamentos.cancelar(c, atualizarTudo)}
      aoMudarSituacao={(n) => situacoes.mudar(c, n, atualizarTudo)}
    />
  );
  const gradeDoDia = (turno?: Turno) => (
    <GradeHorarios grade={grade.data} frescor={grade.frescor} dia={dia} filtro={filtro} turno={turno} consultasPorId={consultaPorId}
      fila={podeAcessarFila ? fila.data : undefined}
      podeEscolher={(id) => alcanceAgendamento === 'equipe' || (alcanceAgendamento === 'proprios' && id === usuario.profissionalId)}
      aoEscolher={escolherHorario} />
  );

  return (
    <div className="tela tela--agenda">
      <CabecalhoTela
        titulo="Agenda"
        descricao={`${saudacao()}, ${usuario.nome.split(' ')[0]}. ${diaPorExtenso()}.`}
        acoes={podeAgendar && <button type="button" className="botao botao--primario" onClick={() => abrirNova()}><Plus size={18} aria-hidden="true" /> Nova consulta</button>}
      />

      <FiltrosAgenda
        visao={visao}
        filtro={filtro}
        profissionais={profissionais.data}
        contagem={contagem}
        aoMudarVisao={(v) => mudar({ visao: v })}
        aoMudarFiltro={(f) => mudar(f)}
      />

      <nav className="semana" aria-label="Dias da semana">
        <button type="button" className="botao botao--secundario botao--icone semana__seta" onClick={() => escolherDia(somarDias(dia, visao === 'turno' ? -1 : -7))} aria-label={visao === 'turno' ? 'Dia anterior' : 'Semana anterior'}><ChevronLeft size={20} /></button>
        {visao === 'semana' ? <span className="semana__espaco" /> : <ol className="semana__dias">
          {semana.map((chave) => {
            const total = (porDia.get(chave) ?? []).filter((c) => c.status !== 'cancelada').length;
            const passado = chave < hoje();
            return (
              <li key={chave}>
                <button type="button" aria-pressed={chave === dia}
                  className={`dia ${chave === dia ? 'dia--escolhido' : ''} ${chave === hoje() ? 'dia--hoje' : ''} ${passado ? 'dia--passado' : ''}`}
                  onClick={() => escolherDia(chave)}>
                  <span className="dia__semana">{diaDaSemanaCurto(chave)}</span>
                  <span className="dia__numero">{diaDoMes(chave)}</span>
                  <span className="dia__total">{consultas.data ? (total ? <>{total}<span className="dia__palavra"> consulta{total > 1 ? 's' : ''}</span></> : 'livre') : '…'}</span>
                </button>
              </li>
            );
          })}
        </ol>}
        <button type="button" className="botao botao--secundario botao--icone semana__seta" onClick={() => escolherDia(somarDias(dia, visao === 'turno' ? 1 : 7))} aria-label={visao === 'turno' ? 'Próximo dia' : 'Próxima semana'}><ChevronRight size={20} /></button>
        {dia !== hoje() && <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => escolherDia(hoje())}>Hoje</button>}
      </nav>

      {visao !== 'dia' && (
      <header className="dia-escolhido__topo">
          <div>
            <h2 className="dia-escolhido__titulo">
              {visao === 'semana'
                ? <>Semana de {dataCurta(`${semana[0]}T12:00:00-03:00`)} a {dataCurta(`${semana[6]}T12:00:00-03:00`)}</>
                : <>{nomeDoDia(dia)}{nomeDoDia(dia).length < 8 && <span className="dia-escolhido__data"> {dataCurta(`${dia}T12:00:00-03:00`)}</span>}</>}
            </h2>
          </div>
          <div className="dia-escolhido__fontes">
            <Atualizacao servico="Agendamento" frescor={consultas.frescor} atualizadoEm={consultas.atualizadoEm} />
            <Atualizacao servico="Notificação" frescor={lembretes.frescor} atualizadoEm={lembretes.atualizadoEm} />
          </div>
        </header>
      )}

      {consultas.frescor === 'desatualizado' && (
        <Aviso tom="perigo">O Agendamento não está respondendo. A agenda abaixo pode não mostrar as alterações mais recentes.</Aviso>
      )}
      {lembretes.frescor === 'indisponivel' && (
        <Aviso tom="alerta">A Notificação não está respondendo. A situação dos lembretes fica desconhecida até ela voltar; a agenda continua funcionando.</Aviso>
      )}
      {lembretes.frescor === 'desatualizado' && (
        <Aviso tom="alerta">A Notificação parou de responder. A situação dos lembretes mostrada é da última leitura e pode estar desatualizada.</Aviso>
      )}

      {consultas.frescor === 'carregando' && <Carregando texto="Carregando a agenda…" />}
      {consultas.frescor === 'indisponivel' && (
        <Vazio titulo="Não foi possível carregar a agenda" acao={<button type="button" className="botao botao--secundario" onClick={() => void consultas.refetch()}>Tentar de novo</button>}>
          O Agendamento não respondeu. A tela tenta de novo sozinha a cada poucos segundos.
        </Vazio>
      )}

      {visao === 'dia' && (
        <div className="agenda-colunas">
          <section className="bloco bloco--lista dia-escolhido" aria-labelledby="titulo-dia">
            <header className="bloco__topo dia-escolhido__topo">
              <div className="bloco__cabeca">
                <h2 id="titulo-dia" className="bloco__titulo">
                  {nomeDoDia(dia)}{nomeDoDia(dia).length < 8 && <span className="dia-escolhido__data"> {dataCurta(`${dia}T12:00:00-03:00`)}</span>}
                </h2>
                {consultas.data && (
                  <p className="bloco__meta">
                    {ativasDoDia.length ? `${ativasDoDia.length} consulta${ativasDoDia.length > 1 ? 's' : ''}` : 'Nenhuma consulta'}
                    {doDia.length > ativasDoDia.length && `, ${doDia.length - ativasDoDia.length} cancelada${doDia.length - ativasDoDia.length > 1 ? 's' : ''}`}
                    {filtroAtivo(filtro) && ' no filtro'}
                    {pendencias > 0 && <strong className="dia-escolhido__pendencias">. {pendencias} aguardando a Notificação</strong>}
                  </p>
                )}
              </div>
              <div className="dia-escolhido__fontes">
                <Atualizacao compacto servico="Agendamento" frescor={consultas.frescor} atualizadoEm={consultas.atualizadoEm} />
                <Atualizacao compacto servico="Notificação" frescor={lembretes.frescor} atualizadoEm={lembretes.atualizadoEm} />
              </div>
            </header>
            {consultas.data && doDia.length === 0 && (
              <Vazio titulo={filtroAtivo(filtro) ? 'Nenhuma consulta neste filtro' : dia < hoje() ? 'Nenhuma consulta neste dia' : 'Dia livre'}
                acao={podeAgendar && dia >= hoje() && <button type="button" className="botao botao--secundario" onClick={() => abrirNova()}>Agendar consulta</button>}>
                {dia >= hoje() && !filtroAtivo(filtro) ? 'Não há consultas marcadas para este dia.' : undefined}
              </Vazio>
            )}
            {doDia.length > 0 && <ol className="horarios">{doDia.map(cartao)}</ol>}
          </section>
          {gradeDoDia()}
        </div>
      )}

      {visao === 'semana' && (
        <VisaoSemana
          semana={semana}
          porDia={porDia}
          lembretePorConsulta={lembretePorConsulta}
          frescorLembretes={lembretes.frescor}
          grade={grade.data}
          filtro={filtro}
          aoAbrirDia={(d) => mudar({ dia: d, visao: 'dia' })}
        />
      )}

      {visao === 'turno' && (
        <VisaoTurno key={dia} dia={dia} consultas={doFiltroProfissional} carregado={!!consultas.data} cartao={cartao} grade={gradeDoDia} />
      )}

      {nova && podeAgendar && (
        <GavetaNovaConsulta
          key={`${nova.dia}-${nova.sugestao?.profissionalId}-${nova.sugestao?.horario}`}
          diaSugerido={nova.dia}
          sugestao={nova.sugestao}
          aoFechar={() => setNova(null)}
          aoAgendar={(c) => { if (visao !== 'semana') escolherDia(chaveDia(c.inicio)); return atualizarTudo(); }}
          aoFalhar={atualizarTudo}
        />
      )}
      {remarcando && <DialogoRemarcar consulta={remarcando} aoFechar={() => setRemarcando(null)} aoRemarcar={atualizarTudo} />}
    </div>
  );
}

function agruparPorDia(consultas: Consulta[]): Map<string, Consulta[]> {
  const mapa = new Map<string, Consulta[]>();
  for (const c of consultas) {
    const chave = chaveDia(c.inicio);
    mapa.set(chave, [...(mapa.get(chave) ?? []), c]);
  }
  for (const lista of mapa.values()) lista.sort((a, b) => a.inicio.localeCompare(b.inicio));
  return mapa;
}

function contarSituacoes(consultas: Consulta[]): Record<StatusConsulta, number> {
  const total = Object.fromEntries(SITUACOES_CONSULTA.map((s) => [s, 0])) as Record<StatusConsulta, number>;
  for (const c of consultas) total[c.status] += 1;
  return total;
}
