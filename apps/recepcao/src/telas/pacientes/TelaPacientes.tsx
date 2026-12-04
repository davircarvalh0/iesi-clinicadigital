import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { motivo } from '../../api/cliente';
import { cadastro } from '../../api/servicos';
import { cpfProtegido, telefone } from '../../dominio/documentos';
import { Avatar, Aviso, CabecalhoTela, Carregando, Vazio } from '../../ui/componentes';

const TAMANHO = 20;

export function TelaPacientes() {
  const [parametros, setParametros] = useSearchParams();
  const busca = parametros.get('busca') ?? '';
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1);
  const [texto, setTexto] = useState(busca);

  // Busca enquanto digita, sem disparar uma requisição por tecla.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (texto.trim() !== busca) setParametros(texto.trim() ? { busca: texto.trim() } : {}, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [texto, busca, setParametros]);

  const lista = useQuery({
    queryKey: ['pacientes', busca, pagina],
    queryFn: ({ signal }) => cadastro.pacientes(busca, pagina, TAMANHO, signal),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
  const dados = lista.data;
  const paginas = dados ? Math.max(1, Math.ceil(dados.totalFiltrado / TAMANHO)) : 1;
  const irPara = (p: number) => setParametros({ ...(busca ? { busca } : {}), pagina: String(p) });

  return (
    <div className="tela">
      <CabecalhoTela
        titulo="Pacientes"
        descricao={dados ? `${dados.total} paciente${dados.total === 1 ? '' : 's'} no cadastro.` : 'Cadastro único da clínica.'}
      />

      <div className="barra-busca">
        <Search size={18} aria-hidden="true" className="barra-busca__icone" />
        <input type="search" aria-label="Buscar por nome ou CPF" placeholder="Buscar por nome ou CPF" value={texto} onChange={(e) => setTexto(e.target.value)} />
        {lista.isFetching && <span className="barra-busca__estado" role="status">buscando…</span>}
      </div>

      {lista.isError && dados && <Aviso tom="perigo">O Cadastro não respondeu ({motivo(lista.error)}). A lista abaixo é da última busca que deu certo.</Aviso>}
      {lista.isPending && <Carregando texto="Carregando pacientes…" />}
      {lista.isError && !dados && (
        <Vazio titulo="Não foi possível carregar os pacientes" acao={<button type="button" className="botao botao--secundario" onClick={() => void lista.refetch()}>Tentar de novo</button>}>
          O Cadastro não respondeu: {motivo(lista.error)}.
        </Vazio>
      )}
      {dados && dados.pacientes.length === 0 && (
        <Vazio titulo={busca ? 'Nenhum paciente encontrado' : 'Nenhum paciente ainda'}>
          {busca ? `Nada corresponde a "${busca}". Confira o nome ou digite o CPF completo.` : 'Os pacientes entram no cadastro quando a primeira consulta deles é agendada.'}
        </Vazio>
      )}

      {dados && dados.pacientes.length > 0 && (
        <>
          {busca && <p className="resumo-lista" role="status">{dados.totalFiltrado} resultado{dados.totalFiltrado === 1 ? '' : 's'} para "{busca}"</p>}
          <div className="tabela-rolagem">
            <table className="tabela tabela--pacientes">
              <thead>
                <tr><th scope="col">Paciente</th><th scope="col">Telefone</th><th scope="col">E-mail</th><th scope="col"><span className="sr">Ações</span></th></tr>
              </thead>
              <tbody>
                {dados.pacientes.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="tabela__pessoa">
                        <Avatar nome={p.nome} tamanho="pequeno" />
                        <div>
                          <span className="tabela__principal">{p.nome}</span>
                          <span className="tabela__secundario">CPF {cpfProtegido(p.cpf)}</span>
                        </div>
                      </div>
                    </td>
                    <td className="numeros" data-rotulo="Telefone">{telefone(p.telefone)}</td>
                    <td className={p.email ? '' : 'tabela__vazio'} data-rotulo="E-mail">{p.email ?? 'sem e-mail'}</td>
                    <td className="tabela__acao">
                      <Link to={`/pacientes/${p.id}`} className="botao botao--secundario botao--pequeno" aria-label={`Ver ficha de ${p.nome}`}>Ver ficha</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota-rodape">Cada pessoa aparece uma vez, mesmo com várias consultas. O CPF aparece protegido.</p>
          {paginas > 1 && (
            <nav className="paginacao" aria-label="Páginas">
              <button type="button" className="botao botao--quieto" disabled={pagina <= 1} onClick={() => irPara(pagina - 1)}>Anterior</button>
              <span>Página {pagina} de {paginas}</span>
              <button type="button" className="botao botao--quieto" disabled={pagina >= paginas} onClick={() => irPara(pagina + 1)}>Próxima</button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
