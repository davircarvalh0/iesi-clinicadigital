import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarSearch, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { motivo } from '../../api/cliente';
import { agendamento } from '../../api/servicos';
import type { PedidoEspera, Profissional } from '../../api/tipos';
import { useLeitura } from '../../app/leitura';
import { escreverEstadoAgenda } from '../../dominio/agenda';
import { chaveDia, dataCurta, dataHora, hoje, hora } from '../../dominio/datas';
import { telefone } from '../../dominio/documentos';
import { Atualizacao, Avatar, Aviso, CabecalhoTela, Carregando, Confirmacao, MenuAcoes, Vazio } from '../../ui/componentes';
import { GavetaIncluirNaFila } from './GavetaIncluirNaFila';

const curta = (dia: string) => dataCurta(`${dia}T12:00:00-03:00`);

/** "Na fila há 3 dias" / "Entrou hoje às 10:32". */
function naFilaHa(criadoEm: string): string {
  const dias = Math.round((Date.parse(`${hoje()}T12:00:00-03:00`) - Date.parse(`${chaveDia(criadoEm)}T12:00:00-03:00`)) / 86_400_000);
  if (dias <= 0) return `Entrou hoje às ${hora(criadoEm)}`;
  return `Na fila há ${dias} dia${dias > 1 ? 's' : ''}`;
}

/** US-31: pacientes aguardando um horário, do pedido mais antigo para o mais novo. */
export function TelaFilaEspera() {
  const cliente = useQueryClient();
  const navegar = useNavigate();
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
        <div className="fichas" role="group" aria-label="Especialidade">
          {[''].concat(especialidades).map((e) => {
            const qtd = (fila.data ?? []).filter((p) => !e || p.especialidade.localeCompare(e, 'pt-BR', { sensitivity: 'base' }) === 0).length;
            return (
              <button key={e || 'todas'} type="button" aria-pressed={especialidade === e}
                className={`ficha-filtro ficha-filtro--sem-ponto ${especialidade === e ? 'ficha-filtro--ativa' : ''}`} onClick={() => setEspecialidade(e)}>
                {e || 'Todas'}<span className="ficha-filtro__qtd">{fila.data ? qtd : '…'}</span>
              </button>
            );
          })}
        </div>
        <Atualizacao compacto servico="Agendamento" frescor={fila.frescor} atualizadoEm={fila.atualizadoEm} />
      </div>

      {fila.frescor === 'carregando' && <Carregando texto="Carregando a fila…" />}
      {fila.frescor === 'indisponivel' && <Aviso tom="perigo">O Agendamento não respondeu. A tela tenta de novo sozinha.</Aviso>}
      {fila.data && lista.length === 0 && (
        <Vazio titulo={especialidade ? 'Ninguém na fila para esta especialidade' : 'Fila de espera vazia'}
          acao={<button type="button" className="botao botao--secundario" onClick={() => setIncluindo(true)}>Incluir paciente</button>} />
      )}

      {lista.length > 0 && (
        <ol className="pedidos">
          {lista.map((p, posicao) => (
            <li key={p.id} className="pedido">
              <span className="pedido__posicao" aria-label={`${posicao + 1}º da fila`}>{posicao + 1}</span>
              <Avatar nome={p.pacienteNome} />
              <div className="pedido__quem">
                <h3 className="pedido__nome">{p.idPaciente ? <Link to={`/pacientes/${p.idPaciente}`}>{p.pacienteNome}</Link> : p.pacienteNome}</h3>
                <p className="pedido__sub" title={`Pedido em ${dataHora(p.criadoEm)}`}>{naFilaHa(p.criadoEm)} · {telefone(p.pacienteTelefone)}</p>
              </div>
              <dl className="pedido__dados">
                <div><dt>Especialidade</dt><dd>{p.especialidade}</dd></div>
                <div><dt>Profissional</dt><dd>{nomeProfissional(p.profissionalId)}</dd></div>
                <div>
                  <dt>Aceita</dt>
                  <dd>{p.desde === p.ate ? curta(p.desde) : `${curta(p.desde)} a ${curta(p.ate)}`}{p.ate < hoje() && <strong className="pedido__encerrado"> · período encerrado</strong>}</dd>
                </div>
              </dl>
              <div className="pedido__acoes">
                {p.observacao && <span className="pedido__obs">{p.observacao}</span>}
                <MenuAcoes rotulo={`Ações para ${p.pacienteNome}`} itens={[
                  { texto: 'Ver horários', icone: <CalendarSearch size={16} aria-hidden="true" />, aoEscolher: () => navegar(`/agenda?${new URLSearchParams(escreverEstadoAgenda({
                    visao: 'semana', dia: p.desde > hoje() ? p.desde : hoje(), especialidade: p.especialidade, profissionalId: p.profissionalId ?? '', situacoes: [],
                  }))}`) },
                  { texto: 'Remover da fila', icone: <Trash2 size={16} aria-hidden="true" />, perigo: true, aoEscolher: () => { remover.reset(); setRemovendo(p); } },
                ]} />
              </div>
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
