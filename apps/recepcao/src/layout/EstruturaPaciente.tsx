import { LogOut, User } from 'lucide-react';
import { useState } from 'react';
import { Link, Outlet } from 'react-router';
import { useSessao, useUsuario } from '../app/sessao';
import { Avatar, MenuAcoes } from '../ui/componentes';
import { SimboloMarca } from '../ui/Marca';
import { DialogoMinhaConta } from './DialogoMinhaConta';

/** Área do paciente: separada da recepção, sem menu nem painéis de equipe — só o essencial. */
export function EstruturaPaciente() {
  const usuario = useUsuario();
  const { sair } = useSessao();
  const [minhaConta, setMinhaConta] = useState(false);

  return (
    <div className="portal-estrutura">
      <a href="#conteudo" className="pular">Ir para o conteúdo</a>
      <header className="portal-topo">
        <Link to="/portal" className="portal-topo__marca" aria-label="Clínica Digital: portal do paciente"><SimboloMarca tamanho={28} /></Link>
        <MenuAcoes rotulo={`Conta de ${usuario.nome}`} gatilho={<Avatar nome={usuario.nome} />} itens={[
          { texto: 'Meus dados', icone: <User size={16} aria-hidden="true" />, aoEscolher: () => setMinhaConta(true) },
          { texto: 'Sair', icone: <LogOut size={16} aria-hidden="true" />, aoEscolher: () => sair() },
        ]} />
      </header>
      <main id="conteudo" className="conteudo" tabIndex={-1}>
        <Outlet />
      </main>
      {minhaConta && <DialogoMinhaConta aoFechar={() => setMinhaConta(false)} />}
    </div>
  );
}
