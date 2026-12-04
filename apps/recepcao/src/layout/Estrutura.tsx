import { Activity, BarChart3, Bell, CalendarClock, CalendarDays, ListPlus, LogOut, Menu, Search, Sun, User, UserCog, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { RECEPCAO } from '../app/perfis';
import { useLeitura } from '../app/leitura';
import { useSessao, useUsuario } from '../app/sessao';
import { saude, type NomeServico } from '../api/servicos';
import { Avatar } from '../ui/componentes';
import { Marca, SimboloMarca } from '../ui/Marca';
import { DialogoMinhaConta } from './DialogoMinhaConta';
import { PainelIntegracao } from './PainelIntegracao';

export const NOME_PERFIL = { administrador: 'Administração', recepcionista: 'Recepção', profissional: 'Profissional', paciente: 'Paciente' } as const;

function lerPreferencia(): boolean {
  try { return localStorage.getItem('clinica.integracao') === 'aberta'; } catch { return false; }
}

export function Estrutura() {
  const usuario = useUsuario();
  const { sair } = useSessao();
  const local = useLocation();
  const recepcao = RECEPCAO.includes(usuario.perfil);
  const [integracao, setIntegracao] = useState(lerPreferencia);
  const [menuAberto, setMenuAberto] = useState(false);
  const [minhaConta, setMinhaConta] = useState(false);

  useEffect(() => setMenuAberto(false), [local.pathname]);
  useEffect(() => {
    try { localStorage.setItem('clinica.integracao', integracao ? 'aberta' : 'fechada'); } catch { /* sem armazenamento */ }
  }, [integracao]);

  return (
    <div className="estrutura">
      <a href="#conteudo" className="pular">Ir para o conteúdo</a>
      <aside className={`lateral ${menuAberto ? 'lateral--aberta' : ''}`}>
        <Marca tamanho={28} className="lateral__marca" />
        {recepcao && <div className="lateral__servicos"><SaudeServicos /></div>}

        <nav className="navegacao" aria-label="Principal">
          {/* Cada grupo só aparece para quem tem permissão nas telas dele (as rotas conferem de novo em App.tsx). */}
          {recepcao && <>
            <p className="navegacao__grupo">Agenda</p>
            <Item para="/hoje" icone={<Sun size={20} />}>Visão do dia</Item>
            <Item para="/agenda" icone={<CalendarDays size={20} />}>Agenda</Item>
            <Item para="/fila-espera" icone={<ListPlus size={20} />}>Fila de espera</Item>
            <span className="navegacao__separador" aria-hidden="true" />
            <Item para="/pacientes" icone={<Users size={20} />}>Pacientes</Item>
            <Item para="/lembretes" icone={<Bell size={20} />}>Lembretes</Item>
          </>}
          {usuario.perfil === 'profissional' && <Item para="/minha-agenda" icone={<CalendarDays size={20} />}>Minha agenda</Item>}
          {usuario.perfil === 'administrador' && <>
            <p className="navegacao__grupo">Equipe e acessos</p>
            <Item para="/administracao/equipe" icone={<UserCog size={20} />}>Equipe</Item>
            <Item para="/administracao/disponibilidade" icone={<CalendarClock size={20} />}>Disponibilidade</Item>
            <p className="navegacao__grupo">Operação</p>
            <Item para="/administracao/operacao" icone={<Activity size={20} />}>Serviços e eventos</Item>
            <Item para="/administracao/relatorios" icone={<BarChart3 size={20} />}>Relatórios</Item>
          </>}
        </nav>

        <div className="lateral__pe">
          <Avatar nome={usuario.nome} cor="forte" />
          <div className="pessoa">
            <span className="pessoa__nome">{usuario.nome}</span>
            <span className="pessoa__perfil">{NOME_PERFIL[usuario.perfil]}</span>
          </div>
          <button type="button" className="botao botao--icone botao--pequeno" onClick={() => { setMenuAberto(false); setMinhaConta(true); }} title="Minha conta" aria-label="Minha conta">
            <User size={18} />
          </button>
          <button type="button" className="botao botao--icone botao--pequeno" onClick={() => sair()} title="Sair" aria-label="Sair">
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      {menuAberto && <div className="lateral__fundo" onClick={() => setMenuAberto(false)} aria-hidden="true" />}
      {minhaConta && <DialogoMinhaConta aoFechar={() => setMinhaConta(false)} />}

      <div className="centro">
        <div className="barra-topo">
          <button type="button" className="botao botao--icone barra-topo__menu" onClick={() => setMenuAberto(true)} aria-label="Abrir menu">
            <Menu size={20} />
          </button>
          <SimboloMarca tamanho={26} className="barra-topo__marca" />
          {recepcao ? <div className="barra-topo__servicos"><SaudeServicos /></div> : <span />}
          {recepcao && (
            <div className="barra-topo__direita">
              <BuscaGlobal />
              <button type="button" className={`botao botao--secundario botao--pequeno integracao-botao ${integracao ? 'integracao-botao--ativo' : ''}`}
                aria-pressed={integracao} onClick={() => setIntegracao((v) => !v)}>
                <span className="integracao-botao__ponto" aria-hidden="true" /> <span className="barra-topo__rotulo">Integração ao vivo</span>
              </button>
            </div>
          )}
        </div>
        <main id="conteudo" className="conteudo" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      {recepcao && integracao && <PainelIntegracao aoFechar={() => setIntegracao(false)} />}
    </div>
  );
}

function Item({ para, icone, children }: { para: string; icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <NavLink to={para} className={({ isActive }) => `navegacao__item ${isActive ? 'navegacao__item--ativo' : ''}`}>
      {icone}<span>{children}</span>
    </NavLink>
  );
}

/** Atalho para a busca de Pacientes: leva o texto digitado para /pacientes?busca=. */
function BuscaGlobal() {
  const navegar = useNavigate();
  const [texto, setTexto] = useState('');
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const busca = texto.trim();
    navegar(busca ? `/pacientes?${new URLSearchParams({ busca })}` : '/pacientes');
    setTexto('');
  };
  return (
    <form className="busca-global" role="search" onSubmit={enviar}>
      <Search size={16} aria-hidden="true" className="busca-global__icone" />
      <input type="search" aria-label="Buscar paciente por nome ou CPF" placeholder="Buscar paciente por nome ou CPF" value={texto} onChange={(e) => setTexto(e.target.value)} />
    </form>
  );
}

export const SERVICOS: { nome: NomeServico; rotulo: string }[] = [
  { nome: 'agendamento', rotulo: 'Agendamento' },
  { nome: 'cadastro', rotulo: 'Cadastro' },
  { nome: 'notificacao', rotulo: 'Notificação' },
];

/** Situação de cada serviço em pílula: ponto + nome; a palavra da situação vai para leitores de tela e para o título. */
export function SaudeServicos({ titulo = true }: { titulo?: boolean }) {
  return (
    <ul className="servicos" aria-label="Situação dos serviços">
      {titulo && <li className="servicos__titulo">Serviços</li>}
      {SERVICOS.map((s) => <Servico key={s.nome} {...s} />)}
    </ul>
  );
}

export function useSaude(nome: NomeServico) {
  const leitura = useLeitura(['saude', nome], (sinal) => saude(nome, sinal), { intervaloMs: 10_000, limiteMs: 35_000 });
  return leitura.isError ? 'fora' : leitura.data?.status === 'ok' ? 'ok' : 'consultando';
}

function Servico({ nome, rotulo }: { nome: NomeServico; rotulo: string }) {
  const estado = useSaude(nome);
  const texto = estado === 'ok' ? 'respondendo' : estado === 'fora' ? 'fora do ar' : 'consultando';
  return (
    <li className={`servicos__item servicos__item--${estado}`} title={`${rotulo}: ${texto}`}>
      <span className="servicos__ponto" aria-hidden="true" />
      <span className="servicos__nome">{rotulo}</span><span className="sr">: {texto}</span>
    </li>
  );
}
