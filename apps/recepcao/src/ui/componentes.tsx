import { Eye, EyeOff, Inbox, MoreHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { iniciais } from '../dominio/documentos';
import { horaSeg } from '../dominio/datas';
import type { Frescor } from '../dominio/frescor';
import type { Tom } from '../dominio/lembretes';

export function Selo({ tom = 'neutro', children, titulo }: { tom?: Tom; children: ReactNode; titulo?: string }) {
  return <span className={`selo selo--${tom}`} title={titulo}>{children}</span>;
}

export function Aviso({ tom = 'alerta', children, acao }: { tom?: 'alerta' | 'perigo' | 'info' | 'ok'; children: ReactNode; acao?: ReactNode }) {
  return (
    <div className={`aviso aviso--${tom}`} role={tom === 'perigo' || tom === 'alerta' ? 'alert' : 'status'}>
      <div className="aviso__texto">{children}</div>
      {acao}
    </div>
  );
}

/** Estado de uma área sem conteúdo: carregando, vazio ou com falha. Sempre diz o que fazer. */
export function Vazio({ titulo, children, acao, icone }: { titulo: string; children?: ReactNode; acao?: ReactNode; icone?: ReactNode }) {
  return (
    <div className="vazio">
      <span className="vazio__icone" aria-hidden="true">{icone ?? <Inbox size={22} />}</span>
      <p className="vazio__titulo">{titulo}</p>
      {children && <p className="vazio__texto">{children}</p>}
      {acao}
    </div>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return <p className="carregando" role="status"><span className="carregando__ponto" aria-hidden="true" />{texto}</p>;
}

/** Linha discreta com a confiabilidade do dado: quando foi atualizado e se está atrasado. */
export function Atualizacao({ frescor, atualizadoEm, servico, compacto }: { frescor: Frescor; atualizadoEm: number | null; servico: string; compacto?: boolean }) {
  const quando = atualizadoEm ? horaSeg(atualizadoEm) : null;
  if (compacto && frescor === 'atual') {
    return <span className="atualizacao atualizacao--atual" role="status"><span className="atualizacao__ponto" aria-hidden="true" />{servico} · {quando}</span>;
  }
  const texto: Record<Frescor, string> = {
    carregando: `Consultando ${servico}…`,
    atual: `${servico} atualizado às ${quando}`,
    atrasado: `${servico} atrasado. Último dado às ${quando}`,
    desatualizado: `${servico} sem resposta. Último dado às ${quando}`,
    indisponivel: `${servico} sem resposta`,
  };
  return <span className={`atualizacao atualizacao--${frescor}`} role="status"><span className="atualizacao__ponto" aria-hidden="true" />{texto[frescor]}</span>;
}

interface PropsSobreposicao {
  titulo: string;
  subtitulo?: ReactNode;
  aoFechar: () => void;
  children: ReactNode;
  rodape?: ReactNode;
  /** Texto à esquerda do rodapé: o que falta para a ação principal ficar disponível. */
  notaRodape?: ReactNode;
  lado?: boolean;
  largura?: 'estreita' | 'media' | 'larga';
}

/** Janela sobre a tela: centralizada (diálogo) ou presa à direita (painel lateral). */
export function Sobreposicao({ titulo, subtitulo, aoFechar, children, rodape, notaRodape, lado = false, largura = 'media', cabecalho }: PropsSobreposicao & { cabecalho?: ReactNode }) {
  const idTitulo = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const primeiro = caixa.current?.querySelector<HTMLElement>('[data-foco-inicial], input:not([disabled]), select, textarea, button:not(.sobreposicao__fechar)');
    (primeiro ?? caixa.current)?.focus();
    const teclas = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); fechar.current(); }
      if (e.key !== 'Tab' || !caixa.current) return;
      const focaveis = [...caixa.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')];
      if (!focaveis.length) return;
      const [ini, fim] = [focaveis[0], focaveis[focaveis.length - 1]];
      if (e.shiftKey && document.activeElement === ini) { e.preventDefault(); fim.focus(); }
      else if (!e.shiftKey && document.activeElement === fim) { e.preventDefault(); ini.focus(); }
    };
    document.addEventListener('keydown', teclas);
    document.body.classList.add('sem-rolagem');
    return () => {
      document.removeEventListener('keydown', teclas);
      document.body.classList.remove('sem-rolagem');
      anterior?.focus?.();
    };
  }, []);

  return (
    <div className={`sobreposicao ${lado ? 'sobreposicao--lado' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div ref={caixa} className={`sobreposicao__caixa sobreposicao__caixa--${largura}`} role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1}>
        <header className="sobreposicao__topo">
          {cabecalho}
          <div className="sobreposicao__textos">
            <h2 id={idTitulo} className="sobreposicao__titulo">{titulo}</h2>
            {subtitulo && <div className="sobreposicao__subtitulo">{subtitulo}</div>}
          </div>
          <button type="button" className="sobreposicao__fechar" onClick={aoFechar} aria-label="Fechar"><X size={20} /></button>
        </header>
        <div className="sobreposicao__corpo">{children}</div>
        {rodape && (
          <footer className="sobreposicao__rodape">
            {notaRodape && <p className="sobreposicao__nota" role="status">{notaRodape}</p>}
            <div className="sobreposicao__botoes">{rodape}</div>
          </footer>
        )}
      </div>
    </div>
  );
}

interface PropsConfirmacao {
  titulo: string;
  children: ReactNode;
  confirmar: string;
  perigo?: boolean;
  ocupado?: boolean;
  erro?: string | null;
  aoConfirmar: () => void;
  aoFechar: () => void;
}

export function Confirmacao({ titulo, children, confirmar, perigo, ocupado, erro, aoConfirmar, aoFechar }: PropsConfirmacao) {
  return (
    <Sobreposicao titulo={titulo} aoFechar={aoFechar} largura="estreita" rodape={<>
      <button type="button" className="botao botao--secundario" onClick={aoFechar}>Voltar</button>
      <button type="button" data-foco-inicial className={`botao ${perigo ? 'botao--perigo' : 'botao--primario'}`} disabled={ocupado} onClick={aoConfirmar}>
        {ocupado ? 'Aguarde…' : confirmar}
      </button>
    </>}>
      <div className="confirmacao">{children}</div>
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
    </Sobreposicao>
  );
}

export function Campo({ rotulo, dica, erro, children, largo }: { rotulo: string; dica?: ReactNode; erro?: string | null; children: ReactNode; largo?: boolean }) {
  return (
    <label className={`campo ${largo ? 'campo--largo' : ''} ${erro ? 'campo--erro' : ''}`}>
      <span className="campo__rotulo">{rotulo}</span>
      {children}
      {dica && !erro && <span className="campo__dica">{dica}</span>}
      {erro && <span className="campo__erro">{erro}</span>}
    </label>
  );
}

export function CabecalhoTela({ titulo, descricao, acoes, children }: { titulo: string; descricao?: ReactNode; acoes?: ReactNode; children?: ReactNode }) {
  return (
    <header className="cabecalho-tela">
      <div className="cabecalho-tela__texto">
        <h1 className="cabecalho-tela__titulo">{titulo}</h1>
        {descricao && <p className="cabecalho-tela__descricao">{descricao}</p>}
        {children}
      </div>
      {acoes && <div className="cabecalho-tela__acoes">{acoes}</div>}
    </header>
  );
}

/** Cor do avatar: escolhida pelo nome, sempre a mesma para a mesma pessoa. */
const CORES_AVATAR = ['pinho', 'coral', 'azul', 'ambar', 'neutro'] as const;
function corDoNome(nome: string): (typeof CORES_AVATAR)[number] {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CORES_AVATAR[h % CORES_AVATAR.length];
}

/** Iniciais em círculo. `cor="forte"` é o avatar da própria conta (Pinho 700). */
export function Avatar({ nome, tamanho = 'medio', cor }: { nome: string; tamanho?: 'pequeno' | 'medio' | 'grande'; cor?: 'forte' }) {
  return <span className={`monograma monograma--${cor ?? corDoNome(nome)} monograma--${tamanho}`} aria-hidden="true">{iniciais(nome)}</span>;
}

export interface ItemMenu { texto: string; icone?: ReactNode; aoEscolher: () => void; perigo?: boolean; desabilitado?: boolean }

/** Botão "⋯" com as ações secundárias de uma linha. Fecha ao escolher, ao clicar fora ou com Esc. */
export function MenuAcoes({ rotulo, itens, gatilho }: { rotulo: string; itens: ItemMenu[]; gatilho?: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!aberto) return;
    raiz.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const teclas = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setAberto(false); raiz.current?.querySelector<HTMLButtonElement>('.menu__gatilho')?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const lista = [...(raiz.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
        const i = lista.indexOf(document.activeElement as HTMLButtonElement);
        lista[(i + (e.key === 'ArrowDown' ? 1 : lista.length - 1)) % lista.length]?.focus();
      }
    };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', teclas);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', teclas); };
  }, [aberto]);
  const visiveis = itens.filter(Boolean);
  if (!visiveis.length) return null;
  return (
    <div className="menu" ref={raiz}>
      <button type="button" className={`menu__gatilho ${gatilho ? 'menu__gatilho--livre' : ''}`} aria-label={rotulo} title={rotulo} aria-haspopup="menu" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto((v) => !v)}>
        {gatilho ?? <MoreHorizontal size={18} aria-hidden="true" />}
      </button>
      {aberto && (
        <div className="menu__lista" role="menu" id={id}>
          {visiveis.map((item) => (
            <button key={item.texto} type="button" role="menuitem" disabled={item.desabilitado}
              className={`menu__item ${item.perigo ? 'menu__item--perigo' : ''}`}
              onClick={() => { setAberto(false); item.aoEscolher(); }}>
              {item.icone}{item.texto}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Campo de senha com o botão de mostrar/ocultar. */
export function EntradaSenha(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visivel, setVisivel] = useState(false);
  return (
    <span className="senha">
      <input {...props} type={visivel ? 'text' : 'password'} />
      <button type="button" className="senha__olho" onClick={() => setVisivel((v) => !v)} aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={visivel}>
        {visivel ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </span>
  );
}

/** Cabeçalho de card: título à esquerda, um dado curto à direita. */
export function TopoCartao({ titulo, id, meta, children }: { titulo: string; id?: string; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="bloco__topo">
      <h2 id={id} className="bloco__titulo">{titulo}</h2>
      {meta && <span className="bloco__meta">{meta}</span>}
      {children}
    </header>
  );
}

/** Cartão do paciente reconhecido pelo CPF nas gavetas. */
export function PacienteEncontrado({ nome, telefone, children }: { nome: string; telefone: string; children?: ReactNode }) {
  return (
    <div className="paciente-encontrado">
      <Avatar nome={nome} />
      <div className="paciente-encontrado__texto">
        <p className="paciente-encontrado__nome">{nome}</p>
        <p className="paciente-encontrado__fone">{telefone}</p>
        {children && <p className="paciente-encontrado__nota">{children}</p>}
      </div>
      <Selo tom="ok">Já é paciente</Selo>
    </div>
  );
}

/** Telefone começado mas incompleto (menos de 10 dígitos). */
export function erroTelefone(fone: string): string | null {
  const n = fone.replace(/\D/g, '').length;
  return n > 0 && n < 10 ? 'Faltam dígitos no telefone.' : null;
}
