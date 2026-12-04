import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarPlus, Heart, Plus } from 'lucide-react';
import { useState } from 'react';
import { motivo } from '../../api/cliente';
import { portal } from '../../api/servicos';
import type { ConsultaPaciente } from '../../api/tipos';
import { useUsuario } from '../../app/sessao';
import { hora } from '../../dominio/datas';
import type { Tom } from '../../dominio/lembretes';
import { Aviso, Carregando, Selo, Vazio } from '../../ui/componentes';
import { GavetaNovaConsultaPaciente } from './GavetaNovaConsultaPaciente';

const CHAVE = ['portal', 'minhas-consultas'];

const SELO_STATUS: Partial<Record<ConsultaPaciente['status'], { tom: Tom; texto: string }>> = {
  confirmada: { tom: 'ok', texto: 'Confirmada' },
  concluida: { tom: 'neutro', texto: 'Concluída' },
  falta: { tom: 'alerta', texto: 'Faltou' },
  cancelada: { tom: 'perigo', texto: 'Cancelada' },
};

/** US-27: portal mínimo do paciente — ver as próprias consultas, confirmar presença e marcar uma nova. */
export function TelaPortal() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  const consultas = useQuery({ queryKey: CHAVE, queryFn: ({ signal }) => portal.minhasConsultas(signal), refetchInterval: 30_000 });
  const [nova, setNova] = useState(false);
  const atualizar = () => cliente.invalidateQueries({ queryKey: CHAVE });

  const ativas = (consultas.data ?? []).filter((c) => c.status === 'agendada' || c.status === 'confirmada');
  const historico = (consultas.data ?? []).filter((c) => c.status === 'concluida' || c.status === 'falta' || c.status === 'cancelada');

  const [proxima, ...outras] = [...ativas].sort((x, y) => x.inicio.localeCompare(y.inicio));
  const anteriores = [...historico].sort((x, y) => y.inicio.localeCompare(x.inicio));
  const marcar = <button type="button" className="botao botao--secundario botao--grande botao--largo" onClick={() => setNova(true)}><Plus size={18} aria-hidden="true" /> Marcar consulta</button>;

  return (
    <div className="tela portal">
      <header>
        <p className="portal__ola">Olá, {usuario.nome.split(' ')[0]}</p>
        <h1 className="portal__titulo">{proxima || !consultas.data ? 'Sua próxima consulta' : 'Suas consultas'}</h1>
      </header>

      {consultas.isPending && <Carregando texto="Carregando suas consultas…" />}
      {consultas.isError && (
        <Vazio titulo="Não foi possível carregar suas consultas" acao={<button type="button" className="botao botao--secundario" onClick={() => void consultas.refetch()}>Tentar de novo</button>}>
          O Agendamento não respondeu. Tente de novo em instantes.
        </Vazio>
      )}

      {consultas.data && (
        <>
          {proxima
            ? <CartaoProxima consulta={proxima} aoAtualizar={atualizar} acaoSecundaria={marcar} />
            : (
              <Vazio titulo="Nenhuma consulta marcada" icone={<CalendarPlus size={22} />}
                acao={<button type="button" className="botao botao--primario" onClick={() => setNova(true)}><Plus size={18} aria-hidden="true" /> Marcar consulta</button>}>
                Escolha um profissional e um horário livre.
              </Vazio>
            )}

          {proxima && (
            <p className="portal__lembrete"><Bell size={18} aria-hidden="true" /> A clínica envia um lembrete antes da consulta pelo canal que você autorizou.</p>
          )}

          {outras.length > 0 && (
            <section className="portal__secao" aria-labelledby="titulo-outras">
              <h2 id="titulo-outras" className="portal__subtitulo">Também marcadas</h2>
              <ol className="portal__lista">{outras.map((c) => <LinhaConsulta key={c.id} consulta={c} aoAtualizar={atualizar} />)}</ol>
            </section>
          )}

          {anteriores.length > 0 && (
            <section className="portal__secao" aria-labelledby="titulo-historico">
              <h2 id="titulo-historico" className="portal__subtitulo">Consultas anteriores</h2>
              <ol className="portal__lista">{anteriores.map((c) => <LinhaConsulta key={c.id} consulta={c} aoAtualizar={atualizar} />)}</ol>
            </section>
          )}
        </>
      )}

      {nova && <GavetaNovaConsultaPaciente aoFechar={() => setNova(false)} aoAgendar={atualizar} />}
    </div>
  );
}

function useConfirmar(c: ConsultaPaciente, aoAtualizar: () => void) {
  const [erro, setErro] = useState<string | null>(null);
  const confirmar = useMutation({
    mutationFn: () => portal.confirmar(c.id),
    onSuccess: () => { setErro(null); aoAtualizar(); },
    onError: (e) => setErro(`Não foi possível confirmar: ${motivo(e)}.`),
  });
  return { confirmar, erro };
}

const seloDe = (c: ConsultaPaciente) => SELO_STATUS[c.status] ?? { tom: 'info' as Tom, texto: 'Agendada' };
const dia = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', weekday: 'short', day: 'numeric', month: 'short' })
  .format(new Date(iso)).replace(/\./g, '').replace(' de ', ' ').replace(/^\w/, (l) => l.toUpperCase());

/** Cartão grande da próxima consulta, com a confirmação de presença. */
function CartaoProxima({ consulta: c, aoAtualizar, acaoSecundaria }: { consulta: ConsultaPaciente; aoAtualizar: () => void; acaoSecundaria: React.ReactNode }) {
  const { confirmar, erro } = useConfirmar(c, aoAtualizar);
  const selo = seloDe(c);
  return (
    <article className="proxima" aria-label="Próxima consulta">
      <Selo tom={selo.tom}>{selo.texto}</Selo>
      <p className="proxima__quando">
        <span className="proxima__dia">{dia(c.inicio)}</span>
        <time className="proxima__hora" dateTime={c.inicio}>{hora(c.inicio)}</time>
      </p>
      <div className="proxima__quem">
        <span className="proxima__icone" aria-hidden="true"><Heart size={20} /></span>
        <div>
          <p className="proxima__profissional">{c.profissional}</p>
          <p className="proxima__especialidade">{c.especialidade} · {c.duracaoMinutos} min</p>
        </div>
      </div>
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      <div className="proxima__acoes">
        {c.podeConfirmar && (
          <button type="button" className="botao botao--primario botao--grande botao--largo" onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>
            {confirmar.isPending ? 'Confirmando…' : 'Confirmar presença'}
          </button>
        )}
        {acaoSecundaria}
      </div>
    </article>
  );
}

function LinhaConsulta({ consulta: c, aoAtualizar }: { consulta: ConsultaPaciente; aoAtualizar: () => void }) {
  const { confirmar, erro } = useConfirmar(c, aoAtualizar);
  const selo = seloDe(c);
  return (
    <li className="portal__item">
      <div className="portal__item-texto">
        <time className="portal__item-quando" dateTime={c.inicio}>{dataCurtaMes(c.inicio)} · {hora(c.inicio)}</time>
        <span className="portal__item-quem">{c.profissional}</span>
        {erro && <span className="campo__erro">{erro}</span>}
      </div>
      {c.podeConfirmar
        ? <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>{confirmar.isPending ? 'Confirmando…' : 'Confirmar'}</button>
        : <Selo tom={selo.tom}>{selo.texto}</Selo>}
    </li>
  );
}

const dataCurtaMes = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: 'numeric', month: 'short' })
  .format(new Date(iso)).replace(/\./g, '').replace(' de ', ' ');
