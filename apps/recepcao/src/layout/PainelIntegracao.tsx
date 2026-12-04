import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Radio, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { useAgora, useLeitura } from '../app/leitura';
import { useUsuario } from '../app/sessao';
import { motivo, statusDe } from '../api/cliente';
import { agendamento, notificacao } from '../api/servicos';
import { hora, horaSeg } from '../dominio/datas';
import { agruparPorEvento } from '../dominio/eventos';
import { Atualizacao, Selo } from '../ui/componentes';

/**
 * O que os serviços fizeram, em tempo real: cada evento publicado pelo Agendamento e o que a Notificação
 * fez com ele. É a vitrine da integração por eventos na demonstração.
 */
export function PainelIntegracao({ aoFechar }: { aoFechar: () => void }) {
  const usuario = useUsuario();
  const eventos = useLeitura(['integracao', 'eventos'], agendamento.eventos, { intervaloMs: 2000 });
  const atividades = useLeitura(['integracao', 'atividades'], notificacao.atividades, { intervaloMs: 2000 });
  const agora = useAgora();
  const [aba, setAba] = useState<'todos' | 'problema'>('todos');
  const grupos = agruparPorEvento(eventos.data ?? [], atividades.data ?? []);
  const comProblema = grupos.filter((g) => g.problema);
  const visiveis = aba === 'todos' ? grupos : comProblema;

  return (
    <aside className="integracao" aria-label="Integração ao vivo">
      <header className="integracao__topo">
        <span className="integracao__icone" aria-hidden="true"><Radio size={22} /></span>
        <div className="integracao__textos">
          <h2 className="integracao__titulo">Integração ao vivo</h2>
          <p className="integracao__sub">Eventos publicados e o que a Notificação fez com eles</p>
        </div>
        <button type="button" className="fechar-circulo" onClick={aoFechar} aria-label="Fechar painel"><X size={18} /></button>
      </header>

      <div className="integracao__fontes">
        <Atualizacao compacto servico="Agendamento" frescor={eventos.frescor} atualizadoEm={eventos.atualizadoEm} />
        <Atualizacao compacto servico="Notificação" frescor={atividades.frescor} atualizadoEm={atividades.atualizadoEm} />
      </div>

      <div className="segmentado integracao__abas" role="group" aria-label="Mostrar">
        <button type="button" aria-pressed={aba === 'todos'} className={`segmentado__item ${aba === 'todos' ? 'segmentado__item--ativo' : ''}`} onClick={() => setAba('todos')}>Todos · {grupos.length}</button>
        <button type="button" aria-pressed={aba === 'problema'} className={`segmentado__item ${aba === 'problema' ? 'segmentado__item--ativo' : ''}`} onClick={() => setAba('problema')}>Com problema · {comProblema.length}</button>
      </div>

      <ol className="integracao__lista" aria-live="polite">
        {visiveis.length === 0 && (
          <li className="integracao__vazia">
            {aba === 'todos' ? 'Nenhum evento ainda. Agende uma consulta para ver a integração acontecer.' : 'Nenhum evento com problema.'}
          </li>
        )}
        {visiveis.map((g) => {
          const novo = agora - Date.parse(g.em) < 15_000;
          return (
            <li key={g.chave} className={`evento ${novo ? 'evento--novo' : ''}`}>
              <div className="evento__topo">
                <span className="evento__tipo">{g.tipo}{novo && <span className="evento__agora">AGORA</span>}</span>
                <time className="evento__hora" dateTime={g.em} title={horaSeg(g.em)}>{hora(g.em)}</time>
              </div>
              {(g.sobre || g.idEvento) && (
                <p className="evento__sobre">
                  {g.sobre}
                  {g.idEvento && <code className="evento__id" title={g.idEvento}>#{g.idEvento.slice(0, 8)}</code>}
                </p>
              )}
              <ol className="evento__passos">
                {g.passos.map((p) => (
                  <li key={p.chave} className="passo">
                    <span className={`passo__marca passo__marca--${p.tom}`} aria-hidden="true">{p.tom === 'ok' && <Check size={12} strokeWidth={3} />}</span>
                    <span className="passo__titulo">{p.titulo}</span>
                    <Selo tom={p.tom}>{p.selo}</Selo>
                    {p.detalhe && <span className="passo__detalhe">{p.detalhe}</span>}
                  </li>
                ))}
                {g.idEvento && !g.passos.some((p) => p.chave.startsWith('a-')) && (
                  <li className="passo">
                    <span className="passo__marca passo__marca--neutro" aria-hidden="true" />
                    <span className="passo__titulo">Notificação recebeu</span>
                    <Selo>Aguardando</Selo>
                  </li>
                )}
              </ol>
            </li>
          );
        })}
      </ol>

      {usuario.perfil === 'administrador' && <ControlesDemonstracao />}
    </aside>
  );
}

/** Controles de demonstração: só existem com TEST_CONTROLS=true e só para o administrador. */
function ControlesDemonstracao() {
  const cliente = useQueryClient();
  const consumo = useLeitura(['demo', 'consumo'], notificacao.consumo, { intervaloMs: 2000 });
  const [mensagem, setMensagem] = useState<string | null>(null);
  const alternar = useMutation({
    mutationFn: (ativo: boolean) => notificacao.definirConsumo(ativo),
    onSuccess: (dados) => cliente.setQueryData(['demo', 'consumo'], dados),
    onError: (e) => setMensagem(`Não foi possível alterar: ${motivo(e)}.`),
  });
  const duplicar = useMutation({
    mutationFn: agendamento.reenviarUltimoEvento,
    onSuccess: () => { setMensagem('Último evento reenviado com o mesmo identificador.'); void cliente.invalidateQueries({ queryKey: ['integracao'] }); },
    onError: (e) => setMensagem(statusDe(e) === 404 ? 'Ainda não há evento para reenviar.' : `Não foi possível reenviar: ${motivo(e)}.`),
  });

  const desligados = consumo.isError && (statusDe(consumo.error) === 404 || statusDe(consumo.error) === 403);
  const noAr = consumo.data?.consumindo;

  return (
    <footer className="integracao__pe" aria-label="Demonstração">
      <div className="integracao__pe-topo">
        <span className="integracao__pe-titulo">Demonstração</span>
        {desligados ? <Selo>Desligados</Selo>
          : consumo.data === undefined ? <Selo>Consultando…</Selo>
          : noAr ? <Selo tom="ok">Notificação no ar</Selo>
          : <Selo tom="perigo">Fora do ar · {consumo.data.naFila} na fila</Selo>}
      </div>
      {desligados ? (
        <p className="nota">Controles de demonstração desligados neste ambiente (TEST_CONTROLS).</p>
      ) : (
        <div className="integracao__pe-botoes">
          <button type="button" aria-pressed={noAr === false} className={`botao botao--pequeno ${noAr === false ? 'botao--perigo' : 'botao--secundario'}`}
            disabled={consumo.data === undefined || alternar.isPending}
            title={noAr === false ? 'A Notificação volta a processar os eventos' : 'A Notificação para de processar; os eventos ficam na fila'}
            onClick={() => { setMensagem(null); alternar.mutate(!noAr); }}>
            {noAr === false ? 'Encerrar falha' : 'Simular falha'}
          </button>
          <button type="button" className="botao botao--secundario botao--pequeno" disabled={duplicar.isPending} onClick={() => { setMensagem(null); duplicar.mutate(); }}>
            <RotateCcw size={15} aria-hidden="true" /> Reenviar evento
          </button>
        </div>
      )}
      {mensagem && <p className="nota" role="status">{mensagem}</p>}
    </footer>
  );
}
