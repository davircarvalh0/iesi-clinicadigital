import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import type { UsuarioSessao } from '../api/tipos';
import { Estrutura } from '../layout/Estrutura';
import { EstruturaPaciente } from '../layout/EstruturaPaciente';
import { TelaEquipe } from '../telas/administracao/TelaEquipe';
import { TelaOperacao } from '../telas/administracao/TelaOperacao';
import { TelaAgenda } from '../telas/agenda/TelaAgenda';
import { TelaEntrar } from '../telas/entrar/TelaEntrar';
import { TelaFilaEspera } from '../telas/fila/TelaFilaEspera';
import { TelaLembretes } from '../telas/lembretes/TelaLembretes';
import { TelaPaciente } from '../telas/pacientes/TelaPaciente';
import { TelaPacientes } from '../telas/pacientes/TelaPacientes';
import { TelaPortal } from '../telas/portal/TelaPortal';
import { TelaMinhaAgenda } from '../telas/profissional/TelaMinhaAgenda';
import { inicioDe, TELAS } from './permissoes';
import { ProvedorSessao, useSessao } from './sessao';

const cliente = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: true, staleTime: 0 },
    mutations: { retry: false },
  },
});

type Regra = (usuario: UsuarioSessao) => boolean;

/** Cada tela exige o que a matriz de acesso permite (app/permissoes.ts); sem permissão, volta ao início. */
function Protegida({ permite, children }: { permite: Regra; children: ReactNode }) {
  const { usuario } = useSessao();
  const local = useLocation();
  if (!usuario) return <Navigate to="/entrar" replace state={{ de: local.pathname }} />;
  if (!permite(usuario)) return <Navigate to={inicioDe(usuario)} replace />;
  return <>{children}</>;
}

const funcionario: Regra = (u) => u.perfil !== 'paciente';
const paciente: Regra = (u) => u.perfil === 'paciente';

function Inicio() {
  const { usuario } = useSessao();
  return <Navigate to={usuario ? inicioDe(usuario) : '/entrar'} replace />;
}

/** Funcionário sem nenhuma tela permitida (não acontece com os modelos atuais). */
function SemAcesso() {
  const { sair } = useSessao();
  return (
    <div className="tela">
      <p>Seu acesso não inclui nenhuma tela. Procure a administração da clínica.</p>
      <button type="button" className="botao botao--secundario" onClick={() => sair()}>Sair</button>
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={cliente}>
      <ProvedorSessao>
        <BrowserRouter>
          <Routes>
            <Route path="/entrar" element={<TelaEntrar />} />
            <Route element={<Protegida permite={funcionario}><Estrutura /></Protegida>}>
              <Route path="/agenda" element={<Protegida permite={TELAS.agenda}><TelaAgenda /></Protegida>} />
              <Route path="/pacientes" element={<Protegida permite={TELAS.pacientes}><TelaPacientes /></Protegida>} />
              <Route path="/pacientes/:id" element={<Protegida permite={TELAS.pacientes}><TelaPaciente /></Protegida>} />
              <Route path="/lembretes" element={<Protegida permite={TELAS.lembretes}><TelaLembretes /></Protegida>} />
              <Route path="/fila-espera" element={<Protegida permite={TELAS.filaEspera}><TelaFilaEspera /></Protegida>} />
              <Route path="/minha-agenda" element={<Protegida permite={TELAS.minhaAgenda}><TelaMinhaAgenda /></Protegida>} />
              <Route path="/administracao/equipe" element={<Protegida permite={TELAS.equipe}><TelaEquipe /></Protegida>} />
              <Route path="/administracao/operacao" element={<Protegida permite={TELAS.operacao}><TelaOperacao /></Protegida>} />
              <Route path="/sem-acesso" element={<SemAcesso />} />
            </Route>
            <Route element={<Protegida permite={paciente}><EstruturaPaciente /></Protegida>}>
              <Route path="/portal" element={<TelaPortal />} />
            </Route>
            <Route path="*" element={<Inicio />} />
          </Routes>
        </BrowserRouter>
      </ProvedorSessao>
    </QueryClientProvider>
  );
}
