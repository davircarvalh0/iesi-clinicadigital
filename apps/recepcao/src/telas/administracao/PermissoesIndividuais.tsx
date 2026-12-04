import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { motivo } from '../../api/cliente';
import { cadastro } from '../../api/servicos';
import type { Acao, Ajuste, PermissaoDaConta, PermissoesDaConta, UsuarioListado } from '../../api/tipos';
import { NOME_PERFIL } from '../../app/permissoes';
import { dataHora } from '../../dominio/datas';
import { descreverAuditoria, motivoGeral, opcoesDe, ORIGEM, rotuloAlcance, valorEfetivo } from '../../dominio/acessos';
import { Aviso, Carregando, Selo, Sobreposicao } from '../../ui/componentes';

// Permissões individuais por funcionário (docs/matriz-acesso.md). Quem decide é o Cadastro: a tela mostra
// o que ele diz ser editável e repassa a recusa, se houver.

/** Botão "Permissões" de uma conta de funcionário. */
export function BotaoPermissoes({ usuario, aoAbrir }: { usuario: UsuarioListado; aoAbrir: (u: UsuarioListado) => void }) {
  if (usuario.perfil === 'paciente') return null;
  return (
    <button type="button" className="botao botao--quieto botao--icone" onClick={() => aoAbrir(usuario)} aria-label={`Permissões de ${usuario.nome}`} title="Permissões">
      <KeyRound size={15} aria-hidden="true" />
    </button>
  );
}

/** Para quem ajusta permissões sem gerenciar contas (gerente): a equipe que ele pode ajustar. */
export function PermissoesDaEquipe() {
  const lista = useQuery({ queryKey: ['usuarios'], queryFn: ({ signal }) => cadastro.usuarios(signal) });
  const [aberto, setAberto] = useState<UsuarioListado | null>(null);
  const equipe = lista.data?.filter((u) => u.ativo && (u.perfil === 'recepcionista' || u.perfil === 'profissional'));
  return (
    <section className="bloco" aria-labelledby="titulo-permissoes-equipe">
      <h2 id="titulo-permissoes-equipe" className="bloco__titulo">Permissões da equipe</h2>
      <p className="nota">Conceda ou revogue ações para uma pessoa, além do modelo do perfil. O que pode ser delegado é definido pela administração.</p>
      {lista.isPending && <Carregando />}
      {lista.isError && <Aviso tom="perigo">Não foi possível carregar: {motivo(lista.error)}.</Aviso>}
      {equipe?.length === 0 && <p className="nota">Nenhuma conta de recepção ou de profissional ativa.</p>}
      <ul className="lista-simples">
        {equipe?.map((u) => (
          <li key={u.id}>
            <strong>{u.nome}</strong>
            <span>{u.email}</span>
            <div className="lista-simples__acoes">
              <Selo tom={u.perfil === 'profissional' ? 'info' : 'neutro'}>{NOME_PERFIL[u.perfil]}</Selo>
              <BotaoPermissoes usuario={u} aoAbrir={setAberto} />
            </div>
          </li>
        ))}
      </ul>
      {aberto && <DialogoPermissoes usuario={aberto} aoFechar={() => setAberto(null)} />}
    </section>
  );
}

/** De onde vem cada permissão da conta, com conceder, revogar ou restaurar o padrão e o histórico. */
export function DialogoPermissoes({ usuario, aoFechar }: { usuario: Pick<UsuarioListado, 'id' | 'nome' | 'perfil'>; aoFechar: () => void }) {
  const cliente = useQueryClient();
  const chave = ['permissoes-conta', usuario.id];
  const visao = useQuery({ queryKey: chave, queryFn: ({ signal }) => cadastro.permissoesUsuario(usuario.id, signal) });
  const trilha = useQuery({ queryKey: ['auditoria-conta', usuario.id], queryFn: ({ signal }) => cadastro.auditoriaUsuario(usuario.id, signal) });
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const mudar = useMutation({
    mutationFn: ({ acao, ajuste }: { acao: Acao; ajuste: Ajuste | null }) =>
      (ajuste === null ? cadastro.restaurarPermissao(usuario.id, acao) : cadastro.ajustarPermissao(usuario.id, acao, ajuste)),
    onMutate: () => { setErro(null); setAviso(null); },
    onSuccess: (dados: PermissoesDaConta, { acao }) => {
      cliente.setQueryData(chave, dados);
      const nova = dados.acoes.find((a) => a.acao === acao);
      if (nova) setAviso(`${acao}: agora ${rotuloAlcance(nova.efetiva).toLowerCase()} (${ORIGEM[nova.origem].rotulo.toLowerCase()}). Vale já, inclusive na sessão aberta.`);
      void cliente.invalidateQueries({ queryKey: ['auditoria-conta', usuario.id] });
      void cliente.invalidateQueries({ queryKey: ['auditoria-acesso'] });
    },
    onError: (e) => setErro(`Não foi possível mudar: ${motivo(e)}.`),
  });

  const acoes = visao.data?.acoes ?? [];
  const geral = motivoGeral(acoes);
  const ajustadas = acoes.filter((a) => a.origem !== 'modelo').length;

  return (
    <Sobreposicao titulo={`Permissões de ${usuario.nome}`} subtitulo={`${NOME_PERFIL[usuario.perfil]}: modelo do perfil${ajustadas ? `, com ${ajustadas} ajuste${ajustadas > 1 ? 's' : ''} individual${ajustadas > 1 ? 'is' : ''}` : ', sem ajustes'}.`}
      largura="larga" aoFechar={aoFechar}
      rodape={<button type="button" className="botao botao--quieto" onClick={aoFechar}>Fechar</button>}>
      {visao.isPending && <Carregando />}
      {visao.isError && <Aviso tom="perigo">Não foi possível carregar: {motivo(visao.error)}.</Aviso>}
      {geral && <Aviso tom="info">{geral}</Aviso>}
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      {aviso && <Aviso tom="ok">{aviso}</Aviso>}
      {visao.data && (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Ação</th><th>Modelo do perfil</th><th>Vale agora</th><th className="tabela__acao">Ajuste</th></tr></thead>
            <tbody>
              {acoes.map((p) => (
                <LinhaPermissao key={p.acao} permissao={p} mostrarMotivo={!geral}
                  ocupado={mudar.isPending && mudar.variables?.acao === p.acao} bloqueado={mudar.isPending}
                  aoMudar={(ajuste) => mudar.mutate({ acao: p.acao, ajuste })} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="formulario__titulo">Histórico de acesso</h3>
      {trilha.isPending && <Carregando />}
      {trilha.isError && <Aviso tom="perigo">Não foi possível carregar o histórico: {motivo(trilha.error)}.</Aviso>}
      {trilha.data?.length === 0 && <p className="nota">Nenhuma mudança registrada.</p>}
      <ul className="lista-simples">
        {trilha.data?.map((e) => (
          <li key={e.id}><span>{dataHora(e.ocorridoEm)}</span> {descreverAuditoria(e)}</li>
        ))}
      </ul>
    </Sobreposicao>
  );
}

function LinhaPermissao({ permissao: p, mostrarMotivo, ocupado, bloqueado, aoMudar }: {
  permissao: PermissaoDaConta; mostrarMotivo: boolean; ocupado: boolean; bloqueado: boolean; aoMudar: (ajuste: Ajuste | null) => void;
}) {
  const origem = ORIGEM[p.origem];
  return (
    <tr>
      <td><span className="tabela__principal">{p.descricao}</span><span className="tabela__secundario">{p.acao}</span></td>
      <td>{rotuloAlcance(p.padrao)}</td>
      <td>
        <span className="tabela__principal">{rotuloAlcance(p.efetiva)}</span>
        <Selo tom={origem.tom} titulo={origem.dica}>{origem.rotulo}</Selo>
      </td>
      <td className="tabela__acao">
        {p.editavel ? (
          <>
            <select aria-label={`Alcance de ${p.acao}`} value={valorEfetivo(p)} disabled={bloqueado}
              onChange={(e) => aoMudar(e.target.value as Ajuste)}>
              {opcoesDe(p).map((o) => <option key={o.valor} value={o.valor}>{o.valor === 'negado' && p.padrao ? 'Sem acesso (revogar)' : o.rotulo}</option>)}
            </select>
            {p.ajuste !== null && (
              <button type="button" className="botao botao--quieto" disabled={bloqueado} onClick={() => aoMudar(null)}>
                {ocupado ? 'Salvando…' : 'Restaurar padrão'}
              </button>
            )}
          </>
        ) : mostrarMotivo && p.motivo ? <span className="tabela__secundario">{p.motivo}</span> : null}
      </td>
    </tr>
  );
}

/** O administrador escolhe quais ações o gerente pode conceder ou revogar. */
export function AcoesDelegaveis() {
  const cliente = useQueryClient();
  const dados = useQuery({ queryKey: ['delegaveis'], queryFn: ({ signal }) => cadastro.delegaveis(signal) });
  const [marcadas, setMarcadas] = useState<Set<Acao> | null>(null);
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'perigo'; texto: string } | null>(null);
  useEffect(() => { if (dados.data) setMarcadas(new Set(dados.data.acoes)); }, [dados.data]);

  const salvar = useMutation({
    mutationFn: (acoes: Acao[]) => cadastro.definirDelegaveis(acoes),
    onSuccess: () => {
      setAviso({ tom: 'ok', texto: 'Salvo. O gerente passa a delegar só o que está marcado.' });
      void cliente.invalidateQueries({ queryKey: ['delegaveis'] });
      void cliente.invalidateQueries({ queryKey: ['auditoria-acesso'] });
    },
    onError: (e) => setAviso({ tom: 'perigo', texto: `Não foi possível salvar: ${motivo(e)}.` }),
  });
  const alternar = (acao: Acao) => setMarcadas((atual) => {
    const nova = new Set(atual);
    if (nova.has(acao)) nova.delete(acao); else nova.add(acao);
    return nova;
  });
  const mudou = !!dados.data && !!marcadas && (marcadas.size !== dados.data.acoes.length || dados.data.acoes.some((a) => !marcadas.has(a)));

  return (
    <section className="bloco" aria-labelledby="titulo-delegaveis">
      <h2 id="titulo-delegaveis" className="bloco__titulo">O que o gerente pode delegar</h2>
      <p className="nota">O gerente concede ou revoga estas ações para contas de recepção e de profissional, até o alcance que ele mesmo tem.</p>
      {dados.isPending && <Carregando />}
      {dados.isError && <Aviso tom="perigo">Não foi possível carregar: {motivo(dados.error)}.</Aviso>}
      {dados.data && marcadas && (
        <form className="formulario" onSubmit={(e) => { e.preventDefault(); setAviso(null); salvar.mutate(dados.data.candidatas.map((c) => c.acao).filter((a) => marcadas.has(a))); }}>
          <fieldset className="opcoes-marcar">
            <legend className="nota">Ações que podem ser delegadas</legend>
            {dados.data.candidatas.map((c) => (
              <label key={c.acao} className="opcoes-marcar__item">
                <input type="checkbox" checked={marcadas.has(c.acao)} onChange={() => alternar(c.acao)} />
                <span>{c.descricao} <small className="nota">({c.acao})</small></span>
              </label>
            ))}
          </fieldset>
          {aviso && <Aviso tom={aviso.tom}>{aviso.texto}</Aviso>}
          <div className="formulario__acoes">
            <button className="botao botao--primario" disabled={!mudou || salvar.isPending}>{salvar.isPending ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Últimas mudanças de acesso na clínica: quem mudou, quando e o quê. */
export function TrilhaAcesso() {
  const trilha = useQuery({ queryKey: ['auditoria-acesso'], queryFn: ({ signal }) => cadastro.auditoriaAcesso(signal) });
  return (
    <section className="bloco" aria-labelledby="titulo-trilha-acesso">
      <h2 id="titulo-trilha-acesso" className="bloco__titulo">Mudanças de acesso</h2>
      {trilha.isPending && <Carregando />}
      {trilha.isError && <Aviso tom="perigo">Não foi possível carregar: {motivo(trilha.error)}.</Aviso>}
      {trilha.data?.length === 0 && <p className="nota">Nenhuma mudança registrada.</p>}
      <ul className="lista-simples">
        {trilha.data?.map((e) => <li key={e.id}><span>{dataHora(e.ocorridoEm)}</span> {descreverAuditoria(e, true)}</li>)}
      </ul>
    </section>
  );
}
