import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { motivo, statusDe } from '../api/cliente';
import { cadastro } from '../api/servicos';
import { useSessao, useUsuario } from '../app/sessao';
import { Avatar, Aviso, Campo, EntradaSenha, Sobreposicao } from '../ui/componentes';
import { NOME_PERFIL } from './Estrutura';

/**
 * US-25: autoatendimento da própria conta. Só pede o nome (não o e-mail): a sessão guarda o e-mail
 * de ninguém — só um administrador vê isso na tela de Equipe — então não daria para mostrar o valor
 * atual antes de deixar a pessoa trocá-lo, e trocar às cegas arrisca travar o próprio acesso.
 */
export function DialogoMinhaConta({ aoFechar }: { aoFechar: () => void }) {
  const usuario = useUsuario();
  const [trocando, setTrocando] = useState(false);
  return (
    <Sobreposicao titulo={usuario.nome} largura="estreita" aoFechar={aoFechar}
      cabecalho={<Avatar nome={usuario.nome} cor="forte" />}
      subtitulo={<span className="conta__sub">Minha conta <span className={`perfil-pilula perfil-pilula--${usuario.perfil}`}>{NOME_PERFIL[usuario.perfil]}</span></span>}
      rodape={<>
        <button type="button" className="botao botao--secundario" onClick={aoFechar}>Voltar</button>
        <button type="submit" form="trocar-senha" className="botao botao--primario" disabled={trocando}>{trocando ? 'Trocando…' : 'Trocar senha'}</button>
      </>}>
      <SecaoNome />
      <SecaoSenha aoMudarEstado={setTrocando} />
    </Sobreposicao>
  );
}

function SecaoNome() {
  const usuario = useUsuario();
  const { atualizarUsuario } = useSessao();
  const [nome, setNome] = useState(usuario.nome);
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'perigo'; texto: string } | null>(null);

  const salvar = useMutation({
    mutationFn: () => cadastro.atualizarMinhaConta({ nome: nome.trim() }),
    onSuccess: () => { atualizarUsuario({ ...usuario, nome: nome.trim() }); setAviso({ tom: 'ok', texto: 'Nome salvo.' }); },
    onError: (e) => setAviso({ tom: 'perigo', texto: statusDe(e) === 409 ? 'E-mail já cadastrado.' : `Não foi possível salvar: ${motivo(e)}.` }),
  });

  const enviar = (e: FormEvent) => { e.preventDefault(); if (salvar.isPending) return; setAviso(null); salvar.mutate(); };
  const inalterado = nome.trim() === usuario.nome;

  return (
    <form className="formulario" onSubmit={enviar}>
      <fieldset className="formulario__grupo">
        <legend className="sr">Nome</legend>
        <div className="linha-campo">
          <Campo rotulo="Nome"><input required minLength={3} maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
          <button type="submit" className="botao botao--secundario" disabled={inalterado || salvar.isPending}>{salvar.isPending ? 'Salvando…' : 'Salvar nome'}</button>
        </div>
      </fieldset>
      {aviso && <Aviso tom={aviso.tom}>{aviso.texto}</Aviso>}
    </form>
  );
}

const MINIMO = 12;

function SecaoSenha({ aoMudarEstado }: { aoMudarEstado: (ocupado: boolean) => void }) {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'perigo'; texto: string } | null>(null);

  const salvar = useMutation({
    mutationFn: () => cadastro.trocarSenha(senhaAtual, novaSenha),
    onSuccess: () => { setAviso({ tom: 'ok', texto: 'Senha alterada.' }); setSenhaAtual(''); setNovaSenha(''); },
    onError: (e) => setAviso({ tom: 'perigo', texto: statusDe(e) === 400 ? `${motivo(e)}.` : `Não foi possível trocar a senha: ${motivo(e)}.` }),
  });

  useEffect(() => aoMudarEstado(salvar.isPending), [salvar.isPending, aoMudarEstado]);
  const enviar = (e: FormEvent) => { e.preventDefault(); if (salvar.isPending) return; setAviso(null); salvar.mutate(); };
  const n = novaSenha.length;
  const faltam = Math.max(0, MINIMO - n);

  return (
    <form id="trocar-senha" className="formulario" onSubmit={enviar}>
      <fieldset className="formulario__grupo">
        <legend>Trocar senha</legend>
        <Campo rotulo="Senha atual"><EntradaSenha autoComplete="current-password" required value={senhaAtual} onChange={(e) => setSenhaAtual(e.target.value)} /></Campo>
        <Campo rotulo="Nova senha" dica={
          <span className="forca">
            <span className="forca__barra" aria-hidden="true"><span style={{ width: `${Math.min(100, (n / MINIMO) * 100)}%` }} className={faltam ? '' : 'forca__cheia'} /></span>
            <span aria-live="polite">{n === 0 ? `Pelo menos ${MINIMO} caracteres.` : faltam ? `${n} de ${MINIMO} caracteres. Faltam ${faltam}.` : `${n} caracteres. Tamanho suficiente.`}</span>
          </span>
        }>
          <EntradaSenha autoComplete="new-password" required minLength={MINIMO} maxLength={128} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} />
        </Campo>
      </fieldset>
      <Aviso tom="info">As outras sessões abertas (outro computador) são encerradas; esta continua.</Aviso>
      {aviso && <Aviso tom={aviso.tom}>{aviso.texto}</Aviso>}
    </form>
  );
}
