import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarSearch, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { motivo } from '../../api/cliente';
import { agendamento } from '../../api/servicos';
import type { PedidoEspera, Profissional } from '../../api/tipos';
import { useLeitura } from '../../app/leitura';
import { escreverEstadoAgenda } from '../../dominio/agenda';
import { chaveDia, dataCurta, hoje, relativo } from '../../dominio/datas';
import { telefone } from '../../dominio/documentos';
import { Atualizacao, Aviso, CabecalhoTela, Carregando, Confirmacao, Vazio } from '../../ui/componentes';
import { GavetaIncluirNaFila } from './GavetaIncluirNaFila';

const curta = (dia: string) => dataCurta(`${dia}T12:00:00-03:00`);

/** US-31: pacientes aguardando um horário, do pedido mais antigo para o mais novo. */
export function TelaFilaEspera() {
  const cliente = useQueryClient();
  const fila = useLeitura(['fila-espera'], agendamento.fila, { intervaloMs: 10_000 });
  const profissionais = useQuery({ queryKey: ['profissionais'], queryFn: ({ signal }) => agendamento.profissionais(signal), staleTime: 60_000 });
  const [especialidade, setEspecialidade] = useState('');
  const [incluindo, setIncluindo] = useState(false);
  const [removendo, setRemovendo] = useState<PedidoEspera | null>(null);

  const atualizar = () => cliente.invalidateQueries({ queryKey: ['fila-espera'] });
  const remover = useMutation({
    mutationFn: (p: PedidoEspera) => agendamento.removerDaFila(p.id),
    onSuccess: async () => { setRemovendo(null); await atualizar(); },
  });

  const nomeProfissional = (id: string | null) => (id ? profissionais.data?.find((p) => p.id === id)?.nome ?? 'Profissional' : 'Qualquer profissional');
  const especialidades = [...new Set((profissionais.data ?? []).map((p) => p.especialidade))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const lista = (fila.data ?? []).filter((p) => !especialidade || p.especialidade.localeCompare(especialidade, 'pt-BR', { sensitivity: 'base' }) === 0);

  return (
    <div className="tela">
      <CabecalhoTela
        titulo="Fila de espera"
        descricao="Pacientes que querem um horário. Ao clicar num horário livre da agenda, a nova consulta mostra quem aceita aquele profissional e dia."
        acoes={<button type="button" className="botao botao--primario" onClick={() => setIncluindo(true)}><Plus size={18} aria-hidden="true" /> Incluir na fila</button>}
      />

      <div className="faixa-estado">
        <label className="filtro-select">
          <span className="filtro-select__rotulo">Especialidade</span>
          <select value={especialidade} onChange={(e) => setEspecialidade(e.target.value)}>
            <option value="">Todas</option>
            {especialidades.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
        <Atualizacao servico="Agendamento" frescor={fila.frescor} atualizadoEm={fila.atualizadoEm} />
      </div>

      {fila.frescor === 'carregando' && <Carregando texto="Carregando a fila…" />}
      {fila.frescor === 'indisponivel' && <Aviso tom="perigo">O Agendamento não respondeu. A tela tenta de novo sozinha.</Aviso>}
      {fila.data && lista.length === 0 && (
        <Vazio titulo={especialidade ? 'Ninguém na fila para esta especialidade' : 'Fila de espera vazia'}
          acao={<button type="button" className="botao botao--secundario" onClick={() => setIncluindo(true)}>Incluir paciente</button>} />
      )}

      {lista.length > 0 && (
        <ol className="horarios">
          {lista.map((p, posicao) => (
            <li key={p.id} className="horario">
              <div className="horario__tempo">
                <span className="horario__hora">{posicao + 1}º</span>
                <span className="horario__duracao" title={`Pedido em ${chaveDia(p.criadoEm)}`}>{relativo(p.criadoEm)}</span>
              </div>
              <article className="consulta">
                <div className="consulta__principal">
                  <h3 className="consulta__paciente">{p.idPaciente ? <Link to={`/pacientes/${p.idPaciente}`}>{p.pacienteNome}</Link> : p.pacienteNome}</h3>
                  <p className="consulta__detalhes">
                    {p.especialidade}, {p.profissionalId ? nomeProfissional(p.profissionalId) : 'qualquer profissional'}
                    <span className="consulta__fone">{telefone(p.pacienteTelefone)}</span>
                  </p>
                  <p className="consulta__detalhes">
                    Aceita de {curta(p.desde)} a {curta(p.ate)}{p.ate < hoje() && <strong className="dia-escolhido__pendencias"> · período encerrado</strong>}
                  </p>
                  {p.observacao && <p className="consulta__nota">{p.observacao}</p>}
                </div>
                <div className="consulta__acoes">
                  <Link className="botao botao--quieto" to={`/agenda?${new URLSearchParams(escreverEstadoAgenda({
                    visao: 'semana', dia: p.desde > hoje() ? p.desde : hoje(), especialidade: p.especialidade, profissionalId: p.profissionalId ?? '', situacoes: [],
                  }))}`}>
                    <CalendarSearch size={16} aria-hidden="true" /> Ver horários
                  </Link>
                  <button type="button" className="botao botao--quieto botao--texto-perigo" onClick={() => { remover.reset(); setRemovendo(p); }}>
                    <Trash2 size={16} aria-hidden="true" /> Remover
                  </button>
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}

      {incluindo && <GavetaIncluirNaFila profissionais={profissionais.data as Profissional[] | undefined} aoFechar={() => setIncluindo(false)} aoIncluir={atualizar} />}
      {removendo && (
        <Confirmacao
          titulo="Remover da fila de espera?"
          confirmar="Remover"
          perigo
          ocupado={remover.isPending}
          erro={remover.isError ? `Não foi removido: ${motivo(remover.error)}.` : null}
          aoFechar={() => setRemovendo(null)}
          aoConfirmar={() => remover.mutate(removendo)}
        >
          <p><strong>{removendo.pacienteNome}</strong> deixa de aparecer como interessado em {removendo.especialidade}.</p>
        </Confirmacao>
      )}
    </div>
  );
}
