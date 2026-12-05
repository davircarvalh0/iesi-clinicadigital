import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { podeNaEquipe } from '../../app/permissoes';
import { useUsuario } from '../../app/sessao';
import { motivo, statusDe } from '../../api/cliente';
import { notificacao } from '../../api/servicos';
import type { LembreteNoPainel, Trilha } from '../../api/tipos';
import { dataHora, horaSeg } from '../../dominio/datas';
import { nomeAtividade } from '../../dominio/eventos';
import { descreverEnvio, RESULTADO_TENTATIVA, SITUACAO, type Tom } from '../../dominio/lembretes';
import { Aviso, Carregando, Confirmacao, Selo, Sobreposicao } from '../../ui/componentes';

interface Passo { chave: string; em: string; titulo: string; detalhe: string | null; tom: Tom }

/** Tudo o que aconteceu com o lembrete, em ordem: atividades, tentativas de envio e decisões (US-13). */
export function passosDaTrilha(t: Trilha): Passo[] {
  const passos: Passo[] = [
    ...t.atividades.map((a) => ({ chave: `a-${a.id}`, em: a.ocorridoEm, titulo: nomeAtividade(a.acao), detalhe: a.descricao, tom: 'neutro' as Tom })),
    ...t.tentativas.map((x) => ({
      chave: `t-${x.id}`, em: x.iniciadaEm,
      titulo: `Tentativa ${x.numero}: ${RESULTADO_TENTATIVA[x.resultado].nome.toLowerCase()}`,
      detalhe: [descreverEnvio(x.modo, x.canal), x.motivo, x.idExterno && `id no provedor ${x.idExterno}`].filter(Boolean).join(' · ') || null,
      tom: RESULTADO_TENTATIVA[x.resultado].tom,
    })),
    ...t.resolucoes.map((r) => ({
      chave: `r-${r.id}`, em: r.registradaEm,
      titulo: r.acao === 'reenviar' ? 'Reenvio decidido pela recepção' : 'Mantido sem reenvio pela recepção',
      detalhe: `Decisão de ${r.solicitante}`, tom: 'marca' as Tom,
    })),
  ];
  return passos.sort((a, b) => new Date(a.em).getTime() - new Date(b.em).getTime());
}

export function GavetaTrilha({ lembrete, aoFechar }: { lembrete: LembreteNoPainel; aoFechar: () => void }) {
  const trilha = useQuery({
    queryKey: ['trilha', lembrete.idConsulta],
    queryFn: ({ signal }) => notificacao.trilha(lembrete.idConsulta, signal),
    refetchInterval: 4000,
  });
  const t = trilha.data;
  const podeResolver = podeNaEquipe(useUsuario(), 'lembrete.resolver');
  const status = t?.lembrete.status ?? lembrete.status;
  const consultaCanceladaEm = t?.lembrete.consultaCanceladaEm ?? lembrete.consultaCanceladaEm ?? null;
  const decidir = status === 'incerto' && !(t?.lembrete.incertoResolvidoEm ?? lembrete.incertoResolvidoEm) && !consultaCanceladaEm;
  const resolverFalha = status === 'devolvido' || status === 'falhou';
  const entregueEm = t?.lembrete.entregueEm ?? lembrete.entregueEm;
  const devolvidoEm = t?.lembrete.devolvidoEm ?? lembrete.devolvidoEm;
  const inicioConsulta = t?.lembrete.inicioConsulta ?? lembrete.inicioConsulta;
  const motivoFalha = t?.lembrete.motivoFalha ?? lembrete.motivoFalha;

  return (
    <Sobreposicao lado largura="media" titulo={`Lembrete de ${lembrete.pacienteNome}`} aoFechar={aoFechar}
      subtitulo={<>Consulta {dataHora(lembrete.inicioConsulta)} com {lembrete.profissional}</>}>
      <div className="trilha-resumo">
        <Selo tom={SITUACAO[status].tom}>{SITUACAO[status].nome}</Selo>
        <p className="nota">{SITUACAO[status].descricao}</p>
        <dl className="dados dados--compacto">
          <div><dt>Envio previsto</dt><dd>{dataHora(t?.lembrete.enviarEm ?? lembrete.enviarEm)}</dd></div>
          {(t?.lembrete.enviadoEm ?? lembrete.enviadoEm) && <div><dt>Aceito em</dt><dd>{dataHora((t?.lembrete.enviadoEm ?? lembrete.enviadoEm)!)}</dd></div>}
          {entregueEm && <div><dt>Entregue em</dt><dd>{dataHora(entregueEm)}</dd></div>}
          {devolvidoEm && <div><dt>Devolvido em</dt><dd>{dataHora(devolvidoEm)}</dd></div>}
          {descreverEnvio(t?.lembrete.modoEnvio ?? lembrete.modoEnvio, t?.lembrete.canalEnvio ?? lembrete.canalEnvio) && (
            <div><dt>Modo</dt><dd>{descreverEnvio(t?.lembrete.modoEnvio ?? lembrete.modoEnvio, t?.lembrete.canalEnvio ?? lembrete.canalEnvio)}</dd></div>
          )}
        </dl>
      </div>

      {decidir && podeResolver && <DecisaoIncerto idConsulta={lembrete.idConsulta} />}
      {resolverFalha && podeResolver && (
        <AcaoFalha
          idConsulta={lembrete.idConsulta}
          status={status}
          inicioConsulta={inicioConsulta}
          motivoFalha={motivoFalha}
          consultaCanceladaEm={consultaCanceladaEm}
        />
      )}

      <h3 className="trilha-titulo">O que aconteceu</h3>
      {trilha.isPending && <Carregando texto="Carregando a trilha…" />}
      {trilha.isError && !t && <Aviso tom="perigo">Não foi possível carregar a trilha: {motivo(trilha.error)}.</Aviso>}
      {t && (
        <ol className="trilha">
          {passosDaTrilha(t).map((p) => (
            <li key={p.chave} className={`trilha__passo trilha__passo--${p.tom}`}>
              <time className="trilha__quando" dateTime={p.em}>{dataHora(p.em).split(' às ')[0]} <strong>{horaSeg(p.em)}</strong></time>
              <p className="trilha__titulo">{p.titulo}</p>
              {p.detalhe && <p className="trilha__detalhe">{p.detalhe}</p>}
            </li>
          ))}
          {passosDaTrilha(t).length === 0 && <li className="nota">Nenhum registro ainda.</li>}
        </ol>
      )}
    </Sobreposicao>
  );
}

/** Envio sem confirmação: só a recepção decide se reenvia, para não mandar mensagem duplicada (US-15). */
function DecisaoIncerto({ idConsulta }: { idConsulta: string }) {
  const cliente = useQueryClient();
  const [acao, setAcao] = useState<'reenviar' | 'manter_sem_reenvio' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const resolver = useMutation({
    mutationFn: (a: 'reenviar' | 'manter_sem_reenvio') => notificacao.resolver(idConsulta, a),
    onSuccess: async () => {
      setAcao(null);
      await Promise.all([cliente.invalidateQueries({ queryKey: ['trilha', idConsulta] }), cliente.invalidateQueries({ queryKey: ['painel-lembretes'] })]);
    },
    onError: (falha) => setErro(statusDe(falha) === 409 ? 'Este envio já não está sem confirmação: outra pessoa decidiu ou a situação mudou.' : `A decisão não foi registrada: ${motivo(falha)}.`),
  });

  return (
    <div className="decisao">
      <p className="decisao__titulo">O provedor não confirmou este envio</p>
      <p className="decisao__texto">A mensagem pode ter chegado ao paciente. Reenviar pode duplicá-la; manter sem reenvio registra que a recepção preferiu não arriscar.</p>
      <div className="decisao__acoes">
        <button type="button" className="botao botao--primario" onClick={() => { setErro(null); setAcao('reenviar'); }}>Reenviar</button>
        <button type="button" className="botao botao--secundario" onClick={() => { setErro(null); setAcao('manter_sem_reenvio'); }}>Manter sem reenvio</button>
      </div>
      {acao && (
        <Confirmacao titulo={acao === 'reenviar' ? 'Reenviar o lembrete?' : 'Manter sem reenvio?'} confirmar={acao === 'reenviar' ? 'Reenviar' : 'Manter sem reenvio'}
          ocupado={resolver.isPending} erro={erro} aoFechar={() => setAcao(null)} aoConfirmar={() => resolver.mutate(acao)}>
          <p>{acao === 'reenviar'
            ? 'O lembrete volta para a fila de envio. Se a primeira mensagem tiver chegado, o paciente recebe duas.'
            : 'Nenhuma nova mensagem será enviada. O envio continua registrado como sem confirmação.'}</p>
          <p className="nota">A decisão fica registrada com o seu nome.</p>
        </Confirmacao>
      )}
    </div>
  );
}

/** Ação clara da recepção quando o e-mail foi devolvido (bounce) ou o envio falhou. */
function AcaoFalha({
  idConsulta, status, inicioConsulta, motivoFalha, consultaCanceladaEm,
}: { idConsulta: string; status: 'devolvido' | 'falhou'; inicioConsulta: string; motivoFalha: string | null; consultaCanceladaEm: string | null }) {
  const cliente = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const consultaFutura = new Date(inicioConsulta).getTime() > Date.now();
  const podeReenviar = consultaFutura && !consultaCanceladaEm;
  const reenviar = useMutation({
    mutationFn: () => notificacao.reenviar(idConsulta),
    onSuccess: async () => {
      setConfirmando(false);
      await Promise.all([
        cliente.invalidateQueries({ queryKey: ['trilha', idConsulta] }),
        cliente.invalidateQueries({ queryKey: ['painel-lembretes'] }),
      ]);
    },
    onError: (falha) => setErro(statusDe(falha) === 409
      ? motivo(falha)
      : `Não foi possível recolocar o lembrete na fila: ${motivo(falha)}.`),
  });

  return (
    <div className="decisao">
      <p className="decisao__titulo">{status === 'devolvido' ? 'E-mail devolvido pelo provedor' : 'O envio do lembrete falhou'}</p>
      {motivoFalha && <p className="decisao__texto"><strong>Motivo:</strong> {motivoFalha}.</p>}
      <p className="decisao__texto">
        {consultaCanceladaEm
          ? 'A consulta foi cancelada após o envio; o histórico da devolução permanece registrado na trilha.'
          : status === 'devolvido'
            ? 'Confira e corrija o e-mail no cadastro do paciente antes de reenviar, ou confirme a consulta por telefone.'
            : 'Você pode tentar reenviar o lembrete agora ou entrar em contato com o paciente por telefone.'}
      </p>
      {podeReenviar ? (
        <div className="decisao__acoes">
          <button type="button" className="botao botao--primario" onClick={() => { setErro(null); setConfirmando(true); }}>
            Reenviar lembrete
          </button>
        </div>
      ) : (
        <p className="nota">
          {consultaCanceladaEm
            ? 'A consulta foi cancelada; não é possível reenviar este lembrete.'
            : 'A consulta já começou; não é mais possível reenviar este lembrete.'}
        </p>
      )}
      {confirmando && (
        <Confirmacao
          titulo="Reenviar o lembrete agora?"
          confirmar="Reenviar"
          ocupado={reenviar.isPending}
          erro={erro}
          aoFechar={() => setConfirmando(false)}
          aoConfirmar={() => reenviar.mutate()}
        >
          <p>O lembrete voltará para a fila com uma nova chave de envio usando o e-mail atual do cadastro do paciente.</p>
          <p className="nota">A solicitação fica registrada com o seu nome na trilha.</p>
        </Confirmacao>
      )}
    </div>
  );
}
