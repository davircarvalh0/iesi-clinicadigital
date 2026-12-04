import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { pode } from '../../app/permissoes';
import { useUsuario } from '../../app/sessao';
import { motivo, statusDe } from '../../api/cliente';
import { agendamento, cadastro } from '../../api/servicos';
import { chaveDia, dataHora, hoje } from '../../dominio/datas';
import { Avatar, Carregando, Selo, TopoCartao, Vazio } from '../../ui/componentes';
import { NOME_CANAL } from './canais';
import { SecaoAutorizacoes } from './SecaoAutorizacoes';
import { SecaoContato } from './SecaoContato';

export function TelaPaciente() {
  const { id = '' } = useParams();
  const cliente = useQueryClient();
  const [editando, setEditando] = useState(false);
  const podeEditar = pode(useUsuario(), 'paciente.editarContato');
  const paciente = useQuery({ queryKey: ['paciente', id], queryFn: ({ signal }) => cadastro.paciente(id, signal), refetchInterval: 10_000 });
  const consultas = useQuery({ queryKey: ['consultas'], queryFn: ({ signal }) => agendamento.consultas(signal), refetchInterval: 10_000 });
  const recarregar = () => Promise.all([
    cliente.invalidateQueries({ queryKey: ['paciente', id] }),
    cliente.invalidateQueries({ queryKey: ['pacientes'] }),
    cliente.invalidateQueries({ queryKey: ['autorizacoes', id] }),
  ]);

  const voltar = <Link to="/pacientes" className="voltar"><ArrowLeft size={16} aria-hidden="true" /> Pacientes</Link>;

  if (paciente.isPending) return <div className="tela">{voltar}<Carregando texto="Carregando o cadastro…" /></div>;
  if (paciente.isError && !paciente.data) {
    return (
      <div className="tela">{voltar}
        <Vazio titulo={statusDe(paciente.error) === 404 ? 'Paciente não encontrado' : 'Não foi possível abrir o cadastro'}
          acao={statusDe(paciente.error) !== 404 && <button type="button" className="botao botao--secundario" onClick={() => void paciente.refetch()}>Tentar de novo</button>}>
          {statusDe(paciente.error) === 404 ? 'Este cadastro não existe mais ou o endereço está incorreto.' : `O Cadastro não respondeu: ${motivo(paciente.error)}.`}
        </Vazio>
      </div>
    );
  }

  const p = paciente.data;
  const dele = (consultas.data ?? []).filter((c) => c.idPaciente === p.id).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const proximas = dele.filter((c) => c.status === 'agendada' && chaveDia(c.inicio) >= hoje());

  const autorizados = p.autorizacoes.filter((a) => a.situacao === 'autorizado').map((a) => NOME_CANAL[a.canal]);
  const TOM = { agendada: 'info', confirmada: 'ok', concluida: 'neutro', falta: 'alerta', cancelada: 'perigo' } as const;
  const NOME = { agendada: 'Agendada', confirmada: 'Confirmada', concluida: 'Concluída', falta: 'Faltou', cancelada: 'Cancelada' } as const;

  return (
    <div className="tela tela--paciente">
      {voltar}
      <header className="ficha">
        <Avatar nome={p.nome} tamanho="grande" />
        <div className="ficha__texto">
          <h1 className="ficha__nome">{p.nome}</h1>
          <div className="ficha__pilulas">
            {autorizados.length
              ? autorizados.map((c) => <Selo key={c} tom="ok">Aceita lembretes por {c}</Selo>)
              : <Selo tom="alerta">Sem autorização de lembrete</Selo>}
            {proximas.length > 0 && <Selo tom="info">{proximas.length} consulta{proximas.length > 1 ? 's' : ''} marcada{proximas.length > 1 ? 's' : ''}</Selo>}
          </div>
        </div>
        {!editando && podeEditar && <button type="button" className="botao botao--secundario" onClick={() => setEditando(true)}><Pencil size={16} aria-hidden="true" /> Editar dados</button>}
      </header>

      <div className="colunas">
        <div className="colunas__principal">
          <SecaoContato paciente={p} aoSalvar={recarregar} editando={editando} setEditando={setEditando} />
          <SecaoAutorizacoes paciente={p} aoRegistrar={recarregar} />
        </div>
        <section className="bloco colunas__lateral" aria-labelledby="titulo-consultas">
          <TopoCartao titulo="Consultas" id="titulo-consultas"
            meta={dele.length > 0 && `${proximas.length ? `${proximas.length} próxima${proximas.length > 1 ? 's' : ''}` : 'Nenhuma futura'} · ${dele.length} no total`} />
          {consultas.isPending && <Carregando />}
          {consultas.isError && !consultas.data && <p className="nota">O Agendamento não respondeu; as consultas não puderam ser carregadas.</p>}
          {consultas.data && dele.length === 0 && <p className="nota">Nenhuma consulta ligada a este cadastro.</p>}
          {dele.length > 0 && (
            <ol className="linha-tempo">
              {dele.map((c) => (
                <li key={c.id} className={`linha-tempo__item linha-tempo__item--${TOM[c.status]}`}>
                  <span className="linha-tempo__ponto" aria-hidden="true" />
                  <div className="linha-tempo__texto">
                    <Link to={`/agenda?dia=${chaveDia(c.inicio)}`} className="linha-tempo__data">{dataHora(c.inicio)}</Link>
                    <span className="linha-tempo__prof">{c.profissional} · {c.especialidade}</span>
                  </div>
                  <Selo tom={TOM[c.status]}>{NOME[c.status]}</Selo>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
