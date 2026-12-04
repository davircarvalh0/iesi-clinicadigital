import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { inicioDoPerfil } from '../../app/perfis';
import { useSessao } from '../../app/sessao';
import { motivo, statusDe } from '../../api/cliente';
import { acesso } from '../../api/servicos';
import { Aviso, Campo, EntradaSenha } from '../../ui/componentes';
import { Marca, SimboloMarca } from '../../ui/Marca';
import { saudacao } from '../../dominio/datas';
import { SaudeServicos, useSaude } from '../../layout/Estrutura';

type Modo = 'entrar' | 'recuperar' | 'redefinir';

export function TelaEntrar() {
  const { usuario, entrar, aviso } = useSessao();
  const [modo, setModo] = useState<Modo>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  const [mensagemConta, setMensagemConta] = useState<string | null>(null);

  if (usuario) return <Navigate to={inicioDoPerfil(usuario.perfil)} replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setEntrando(true);
    try {
      await entrar(email.trim(), senha);
    } catch (falha) {
      const status = statusDe(falha);
      setErro(status === 401 || status === 400 ? 'E-mail ou senha não conferem.' : status === 429 ? `${motivo(falha)}.` : `Não foi possível entrar: ${motivo(falha)}.`);
      setSenha('');
    } finally {
      setEntrando(false);
    }
  };

  const irPara = (novo: Modo) => { setErro(null); setMensagemConta(null); setModo(novo); };

  return (
    <div className="entrada">
      <div className="entrada__lado-form">
        <Link to="/" className="entrada__marca" aria-label="Clínica Digital: página inicial"><Marca tamanho={30} /></Link>
        <div className="entrada__cartao">
          {modo === 'entrar' && (
            <form onSubmit={enviar} className="formulario-entrada" noValidate={false}>
              <div>
                <h1 className="formulario-entrada__titulo">{saudacao()}<span className="ponto-coral">.</span></h1>
                <p className="formulario-entrada__texto">Entre com o e-mail da clínica para abrir a agenda.</p>
              </div>
              {mensagemConta && <Aviso tom="ok">{mensagemConta}</Aviso>}
              {aviso && <Aviso tom="info">{aviso}</Aviso>}
              <Campo rotulo="E-mail">
                <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus placeholder="voce@clinica.com.br" />
              </Campo>
              <div className="campo">
                <div className="campo__cabeca">
                  <label htmlFor="senha-entrar" className="campo__rotulo">Senha</label>
                  <button type="button" className="link-botao" onClick={() => irPara('recuperar')}>Esqueci a senha</button>
                </div>
                <EntradaSenha id="senha-entrar" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
              </div>
              {erro && <Aviso tom="perigo">{erro}</Aviso>}
              <button className="botao botao--primario botao--grande botao--largo" disabled={entrando}>{entrando ? 'Entrando…' : 'Entrar'}</button>
              <p className="formulario-entrada__rodape">Sem acesso? Peça à administração da clínica.</p>
            </form>
          )}

          {modo === 'recuperar' && <FormularioRecuperar aoEnviado={(msg) => { setMensagemConta(msg); setModo('redefinir'); }} aoVoltar={() => irPara('entrar')} aoTerCodigo={() => irPara('redefinir')} />}
          {modo === 'redefinir' && <FormularioRedefinir mensagemInicial={mensagemConta} aoConcluido={() => { setSenha(''); setMensagemConta('Senha alterada. Entre com a nova senha.'); setModo('entrar'); }} aoVoltar={() => irPara('entrar')} />}
        </div>
        <p className="entrada__aviso">Protótipo acadêmico. Use somente dados fictícios.</p>
      </div>
      <PainelEntrada />
    </div>
  );
}

/** Painel Pinho 700: o que a recepção encontra ao entrar e a situação dos serviços. */
function PainelEntrada() {
  const estados = [useSaude('agendamento'), useSaude('cadastro'), useSaude('notificacao')];
  const fora = estados.filter((e) => e === 'fora').length;
  const rodape = estados.every((e) => e === 'ok') ? 'Todos os serviços respondendo.'
    : fora ? `${fora} serviço${fora > 1 ? 's' : ''} fora do ar. A agenda mostra o que for possível.`
    : 'Consultando os serviços…';
  return (
    <aside className="entrada__painel" aria-label="Sobre a Clínica Digital">
      <SimboloMarca versao="negativa" tamanho={520} className="entrada__marca-dagua" />
      <p className="entrada__sobrelinha">Recepção e agenda</p>
      <div>
        <p className="entrada__painel-titulo">A agenda abre onde você parou.</p>
        <p className="entrada__painel-texto">Consultas do dia, check-in na chegada, fila de espera e a situação de cada lembrete, no mesmo balcão.</p>
      </div>
      <div className="entrada__servicos">
        <SaudeServicos titulo={false} />
        <p className="entrada__rodape-servicos" role="status">{rodape}</p>
      </div>
    </aside>
  );
}

function FormularioRecuperar({ aoEnviado, aoVoltar, aoTerCodigo }: { aoEnviado: (mensagem: string) => void; aoVoltar: () => void; aoTerCodigo: () => void }) {
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const { mensagem } = await acesso.recuperarSenha(email.trim());
      aoEnviado(mensagem);
    } catch (falha) {
      const status = statusDe(falha);
      setErro(status === 429 ? `${motivo(falha)}.` : `Não foi possível enviar: ${motivo(falha)}.`);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="formulario-entrada">
      <h1 className="formulario-entrada__titulo">Recuperar senha</h1>
      <p className="formulario-entrada__texto">Informe o e-mail da sua conta. Se ele estiver cadastrado, enviaremos um código para redefinir a senha.</p>
      <Campo rotulo="E-mail">
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      </Campo>
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      <button className="botao botao--primario botao--grande botao--largo" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar código'}</button>
      <button type="button" className="botao botao--quieto" onClick={aoTerCodigo}>Já tenho um código</button>
      <button type="button" className="botao botao--quieto" onClick={aoVoltar}>Voltar para entrar</button>
    </form>
  );
}

function FormularioRedefinir({ mensagemInicial, aoConcluido, aoVoltar }: { mensagemInicial: string | null; aoConcluido: () => void; aoVoltar: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await acesso.redefinirSenha(codigo.trim(), novaSenha);
      aoConcluido();
    } catch (falha) {
      const status = statusDe(falha);
      setErro(status === 400 || status === 429 ? `${motivo(falha)}.` : `Não foi possível trocar a senha: ${motivo(falha)}.`);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="formulario-entrada">
      <h1 className="formulario-entrada__titulo">Trocar senha</h1>
      {mensagemInicial
        ? <Aviso tom="ok">{mensagemInicial}</Aviso>
        : <p className="formulario-entrada__texto">Informe o código recebido e a nova senha.</p>}
      <Campo rotulo="Código"><input required value={codigo} onChange={(e) => setCodigo(e.target.value)} autoFocus /></Campo>
      <Campo rotulo="Nova senha" dica="Pelo menos 12 caracteres.">
        <EntradaSenha autoComplete="new-password" required minLength={12} maxLength={128} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} />
      </Campo>
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      <button className="botao botao--primario botao--grande botao--largo" disabled={enviando}>{enviando ? 'Trocando…' : 'Trocar senha'}</button>
      <button type="button" className="botao botao--quieto" onClick={aoVoltar}>Voltar para entrar</button>
    </form>
  );
}
