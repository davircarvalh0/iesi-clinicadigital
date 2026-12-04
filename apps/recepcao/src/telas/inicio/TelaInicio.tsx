import { ArrowRight, Bell, CalendarDays, Check, ListPlus, Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import { inicioDoPerfil } from '../../app/perfis';
import { useSessao } from '../../app/sessao';
import { Avatar, Selo } from '../../ui/componentes';
import { Marca } from '../../ui/Marca';
import { linkWhatsapp } from '../../app/contato';

/**
 * Página inicial pública, conforme o protótipo: herói com prévia da agenda, três recursos,
 * "Como funciona" em três passos, o portal do paciente e o convite final em Pinho 900.
 * As prévias usam dados fictícios: o projeto é um protótipo acadêmico.
 */
export function TelaInicio() {
  const { usuario } = useSessao();
  const destino = usuario ? inicioDoPerfil(usuario.perfil) : '/entrar';
  const rotuloEntrar = usuario ? 'Abrir a recepção' : 'Entrar';
  // O portal usa a mesma entrada: quem entra com conta de paciente cai direto no /portal.
  const destinoPortal = usuario?.perfil === 'paciente' ? '/portal' : '/entrar';

  return (
    <div className="landing">
      <a href="#conteudo" className="pular">Ir para o conteúdo</a>
      <header className="landing__topo">
        <Link to="/" className="landing__marca" aria-label="Clínica Digital: página inicial"><Marca tamanho={30} /></Link>
        <nav className="landing__nav" aria-label="Seções">
          <a href="#recursos">Recursos</a>
          <a href="#como-funciona">Como funciona</a>
          <a href="#paciente">Para pacientes</a>
        </nav>
        <div className="landing__topo-acoes">
          <Link to={destinoPortal} className="botao botao--quieto landing__link-portal">Portal do paciente</Link>
          <Link to={destino} className="botao botao--secundario">{rotuloEntrar}</Link>
          <FalarComAGente destino={destino} className="botao botao--primario landing__falar-topo" />
        </div>
      </header>

      <main id="conteudo">
        <section className="landing__heroi">
          <div className="landing__heroi-texto">
            <span className="landing__selo"><Sparkles size={14} aria-hidden="true" /> Agenda, cadastro e lembretes num só lugar</span>
            <h1 className="landing__titulo">
              A recepção da sua clínica, <span className="landing__destaque">em dia</span><span className="ponto-coral">.</span>
            </h1>
            <p className="landing__subtitulo">
              Marque consultas, registre a chegada do paciente e acompanhe cada lembrete enviado por WhatsApp ou e-mail.
              Tudo numa tela só, pensada para quem atende o dia inteiro.
            </p>
            <div className="landing__acoes">
              <Link to={destino} className="botao botao--primario botao--grande">Começar agora <ArrowRight size={18} aria-hidden="true" /></Link>
              <a href="#como-funciona" className="botao botao--secundario botao--grande">Ver como funciona</a>
            </div>
            <p className="landing__paciente-atalho">É paciente? <Link to={destinoPortal}>Acesse o portal do paciente</Link></p>
          </div>
          <PreviaAgenda />
        </section>

        <section id="recursos" className="landing__secao" aria-labelledby="titulo-recursos">
          <h2 id="titulo-recursos" className="landing__titulo-secao">O que a recepção faz todo dia, sem planilha paralela.</h2>
          <div className="landing__recursos">
            <article className="recurso">
              <span className="recurso__icone" aria-hidden="true"><CalendarDays size={22} /></span>
              <h3 className="recurso__titulo">Agenda por dia, semana e turno</h3>
              <p className="recurso__texto">Horários livres de cada profissional, check-in na chegada e remarcação em poucos cliques.</p>
            </article>
            <article className="recurso">
              <span className="recurso__icone" aria-hidden="true"><Bell size={22} /></span>
              <h3 className="recurso__titulo">Lembretes com situação</h3>
              <p className="recurso__texto">Cada envio mostra o que aconteceu: programado, aceito pelo provedor, falhou ou sem confirmação.</p>
            </article>
            <article className="recurso">
              <span className="recurso__icone" aria-hidden="true"><ListPlus size={22} /></span>
              <h3 className="recurso__titulo">Fila de espera</h3>
              <p className="recurso__texto">Quem quer um horário mais cedo entra na fila e aparece como sugestão quando uma vaga abre.</p>
            </article>
          </div>
        </section>

        <section id="como-funciona" className="landing__faixa" aria-labelledby="titulo-como-funciona">
          <div className="landing__secao">
            <h2 id="titulo-como-funciona" className="landing__titulo-secao">Como funciona</h2>
            <ol className="landing__passos">
              <li className="passo-landing">
                <span className="passo-landing__numero">1</span>
                <h3 className="recurso__titulo">Busque pelo CPF</h3>
                <p className="recurso__texto">O cadastro reconhece quem já é paciente e preenche os dados. Paciente novo é cadastrado junto com a consulta.</p>
              </li>
              <li className="passo-landing">
                <span className="passo-landing__numero">2</span>
                <h3 className="recurso__titulo">Escolha o horário</h3>
                <p className="recurso__texto">A grade mostra o que está livre por profissional. Se abrir uma vaga, a fila de espera sugere quem chamar.</p>
              </li>
              <li className="passo-landing">
                <span className="passo-landing__numero">3</span>
                <h3 className="recurso__titulo">O lembrete sai sozinho</h3>
                <p className="recurso__texto">Antes da consulta, o paciente recebe o lembrete pelo canal que autorizou, e a recepção vê se chegou.</p>
              </li>
            </ol>
          </div>
        </section>

        <section id="paciente" className="landing__secao landing__paciente" aria-labelledby="titulo-paciente">
          <div className="landing__paciente-texto">
            <h2 id="titulo-paciente" className="landing__titulo-secao">E o paciente tem o portal dele.</h2>
            <p className="landing__subtitulo">
              No portal, o paciente vê a próxima consulta, confirma a presença ou marca um novo horário. O acesso é criado pela recepção.
            </p>
            <ul className="landing__lista">
              <li><Check size={18} aria-hidden="true" /> Próxima consulta sempre à mão</li>
              <li><Check size={18} aria-hidden="true" /> Confirmação em um toque</li>
              <li><Check size={18} aria-hidden="true" /> Histórico das consultas</li>
            </ul>
            <Link to={destinoPortal} className="botao botao--primario botao--grande">Acessar o portal do paciente <ArrowRight size={18} aria-hidden="true" /></Link>
          </div>
          <PreviaPortal />
        </section>

        <section className="landing__convite" aria-labelledby="titulo-convite">
          <h2 id="titulo-convite" className="landing__convite-titulo">Quer ver com a agenda da sua clínica?</h2>
          <div className="landing__acoes">
            <FalarComAGente destino={destino} className="botao botao--grande landing__botao-claro" />
            <Link to={destino} className="botao botao--grande landing__botao-contorno">{rotuloEntrar}</Link>
          </div>
        </section>
      </main>

      <footer className="landing__rodape">
        <Marca versao="negativa" tamanho={26} />
        <p>© 2026 Clínica Digital · Protótipo acadêmico, só com dados fictícios.</p>
      </footer>
    </div>
  );
}

const PREVIA = [
  { hora: '08:30', paciente: 'Maria Souza', detalhe: 'Dra. Ana Lima · Clínica geral', selo: <Selo tom="neutro">Concluída</Selo> },
  { hora: '09:00', paciente: 'João Pereira', detalhe: 'Dr. Paulo Reis · Cardiologia', selo: <Selo tom="ok">Chegou 08:52</Selo> },
  { hora: '09:30', paciente: 'Lúcia Ramos', detalhe: 'Dra. Ana Lima · Clínica geral', selo: <Selo tom="ok">Confirmada</Selo> },
  { hora: '10:00', paciente: 'Carlos Mendes', detalhe: 'Dr. Paulo Reis · Cardiologia', selo: <Selo tom="info">Agendada</Selo> },
];

/** Prévia ilustrativa da agenda do dia, com o aviso flutuante de lembrete enviado. */
function PreviaAgenda() {
  return (
    <figure className="previa" aria-label="Exemplo da agenda do dia na recepção">
      <div className="previa__cartao">
        <div className="previa__topo">
          <div>
            <p className="previa__dia">Hoje <span className="previa__data">10/12</span></p>
            <p className="previa__resumo">12 consultas · 3 horários livres</p>
          </div>
          <span className="previa__novo"><span aria-hidden="true" />Ao vivo</span>
        </div>
        <ol className="previa__lista">
          {PREVIA.map((c) => (
            <li key={c.hora} className="previa__linha">
              <time className="previa__hora">{c.hora}</time>
              <Avatar nome={c.paciente} tamanho="pequeno" />
              <div className="previa__consulta">
                <span className="previa__paciente">{c.paciente}</span>
                <span className="previa__detalhe">{c.detalhe}</span>
              </div>
              {c.selo}
            </li>
          ))}
        </ol>
      </div>
      <div className="previa__toast" aria-hidden="true">
        <span className="previa__toast-icone"><Bell size={16} /></span>
        <div>
          <p className="previa__toast-titulo">Lembrete enviado</p>
          <p className="previa__toast-texto">Carlos Mendes · WhatsApp</p>
        </div>
      </div>
    </figure>
  );
}

/** Prévia do portal do paciente, em formato de celular. */
function PreviaPortal() {
  return (
    <figure className="celular" aria-label="Exemplo do portal do paciente">
      <div className="celular__tela">
        <p className="celular__ola">Olá, Maria<span className="ponto-coral">.</span></p>
        <div className="celular__cartao">
          <p className="celular__rotulo">Próxima consulta</p>
          <p className="celular__quando">Ter, 15 de dez · 14:30</p>
          <p className="celular__quem">Dra. Ana Lima · Clínica geral</p>
          <Selo tom="info">Agendada</Selo>
          <span className="botao botao--primario botao--largo" aria-hidden="true">Confirmar presença</span>
          <span className="botao botao--secundario botao--largo" aria-hidden="true">Marcar consulta</span>
        </div>
        <p className="celular__rotulo">Histórico</p>
        <div className="celular__historico">
          <time>02/12 · 09:00</time>
          <Selo tom="neutro">Concluída</Selo>
        </div>
      </div>
    </figure>
  );
}

/** Abre o WhatsApp da clínica; sem número configurado, leva para a entrada. */
function FalarComAGente({ destino, className }: { destino: string; className: string }) {
  const whatsapp = linkWhatsapp();
  return whatsapp
    ? <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={className}>Falar com a gente</a>
    : <Link to={destino} className={className}>Falar com a gente</Link>;
}
