import { useMutation } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { motivo, tipoDaFalha } from '../../api/cliente';
import { agendamento, cadastro } from '../../api/servicos';
import type { Profissional } from '../../api/tipos';
import { hoje, somarDias } from '../../dominio/datas';
import { cpfCompleto, mascararCpfDigitado, mascararTelefoneDigitado, soDigitos, telefone } from '../../dominio/documentos';
import { Aviso, Campo, erroTelefone, PacienteEncontrado, Sobreposicao } from '../../ui/componentes';

interface Props {
  profissionais: Profissional[] | undefined;
  aoFechar: () => void;
  aoIncluir: () => Promise<unknown>;
}

type Busca = { estado: 'inicial' | 'buscando' | 'novo' | 'indisponivel' } | { estado: 'encontrado'; id: string };

/** US-31: inclui um paciente na fila de espera. O CPF é conferido no Cadastro, como na nova consulta. */
export function GavetaIncluirNaFila({ profissionais, aoFechar, aoIncluir }: Props) {
  const [cpf, setCpf] = useState('');
  const [busca, setBusca] = useState<Busca>({ estado: 'inicial' });
  const [nome, setNome] = useState('');
  const [fone, setFone] = useState('');
  const [especialidade, setEspecialidade] = useState('');
  const [profissionalId, setProfissionalId] = useState('');
  const [desde, setDesde] = useState(hoje());
  const [ate, setAte] = useState(somarDias(hoje(), 14));
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const ativos = (profissionais ?? []).filter((p) => p.ativo);
  const especialidades = [...new Set(ativos.map((p) => p.especialidade))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const daEspecialidade = ativos.filter((p) => p.especialidade === especialidade);

  const buscar = async (valor: string) => {
    setBusca({ estado: 'buscando' });
    try {
      const { paciente } = await cadastro.buscarCpf(valor);
      if (paciente) { setBusca({ estado: 'encontrado', id: paciente.id }); setNome(paciente.nome); setFone(telefone(paciente.telefone)); }
      else setBusca({ estado: 'novo' });
    } catch {
      setBusca({ estado: 'indisponivel' });
    }
  };
  const mudarCpf = (valor: string) => {
    const mascarado = mascararCpfDigitado(valor);
    if (soDigitos(mascarado) === soDigitos(cpf)) { setCpf(mascarado); return; }
    setCpf(mascarado);
    setBusca({ estado: 'inicial' });
    setNome(''); setFone('');
    if (cpfCompleto(mascarado)) void buscar(mascarado);
  };

  const encontrado = busca.estado === 'encontrado';
  const digitar = busca.estado === 'novo' || busca.estado === 'indisponivel';
  const pronto = cpfCompleto(cpf) && (encontrado || digitar) && nome.trim().length >= 3 && soDigitos(fone).length >= 10
    && !!especialidade && !!desde && !!ate && desde <= ate;

  const falta = !cpfCompleto(cpf) ? 'Digite o CPF do paciente.'
    : busca.estado === 'buscando' ? 'Procurando o CPF no Cadastro…'
    : nome.trim().length < 3 ? 'Falta o nome do paciente.'
    : soDigitos(fone).length < 10 ? 'Falta o telefone do paciente.'
    : !especialidade ? 'Escolha a especialidade.'
    : desde > ate ? 'O período termina antes de começar.'
    : null;

  const incluir = useMutation({
    mutationFn: () => agendamento.incluirNaFila({
      idPaciente: busca.estado === 'encontrado' ? busca.id : undefined,
      nome: nome.trim(), cpf, telefone: fone, especialidade,
      profissionalId: profissionalId || undefined, desde, ate, observacao: observacao.trim() || undefined,
    }),
    onSuccess: async () => { await aoIncluir(); aoFechar(); },
    onError: (falha) => setErro(tipoDaFalha(falha) === 'incerta'
      ? 'O Agendamento não respondeu. Confira a fila antes de tentar de novo.'
      : `O paciente não foi incluído: ${motivo(falha)}.`),
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!pronto || incluir.isPending) return;
    setErro(null);
    incluir.mutate();
  };

  return (
    <Sobreposicao lado titulo="Incluir na fila de espera" subtitulo="O paciente aparece como sugestão quando abrir um horário compatível." aoFechar={aoFechar} notaRodape={pronto ? null : falta} rodape={<>
      <button type="button" className="botao botao--secundario" onClick={aoFechar}>Voltar</button>
      <button type="submit" form="incluir-fila" className="botao botao--primario" disabled={!pronto || incluir.isPending}>
        {incluir.isPending ? 'Incluindo…' : 'Incluir na fila'}
      </button>
    </>}>
      <form id="incluir-fila" className="formulario" onSubmit={enviar}>
        <fieldset className="formulario__grupo">
          <legend>Paciente</legend>
          <div className="busca-cpf">
            <Campo rotulo="CPF" dica="O Cadastro reconhece quem já é paciente.">
              <input inputMode="numeric" placeholder="000.000.000-00" value={cpf} autoComplete="off" onChange={(e) => mudarCpf(e.target.value)} />
            </Campo>
            <button type="button" className="botao botao--secundario" disabled={!cpfCompleto(cpf) || busca.estado === 'buscando' || encontrado} onClick={() => void buscar(cpf)}>
              <Search size={16} aria-hidden="true" /> Buscar
            </button>
          </div>
          <div role="status" className="busca-cpf__resultado">
            {busca.estado === 'buscando' && <p className="nota">Procurando no Cadastro…</p>}
            {encontrado && <PacienteEncontrado nome={nome} telefone={fone} />}
            {busca.estado === 'novo' && <Aviso tom="info"><strong>Paciente novo.</strong> Preencha nome e telefone.</Aviso>}
            {busca.estado === 'indisponivel' && <Aviso tom="alerta">O Cadastro não respondeu. Preencha nome e telefone.</Aviso>}
          </div>
          {digitar && (
            <div className="formulario__linha">
              <Campo rotulo="Nome completo"><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" required /></Campo>
              <Campo rotulo="Telefone (WhatsApp)" erro={erroTelefone(fone)}>
                <input inputMode="tel" placeholder="(81) 90000-0000" value={fone} onChange={(e) => setFone(mascararTelefoneDigitado(e.target.value))} required />
              </Campo>
            </div>
          )}
        </fieldset>

        <fieldset className="formulario__grupo">
          <legend>Pedido</legend>
          <div className="formulario__linha">
            <Campo rotulo="Especialidade">
              <select value={especialidade} onChange={(e) => { setEspecialidade(e.target.value); setProfissionalId(''); }} required>
                <option value="">Escolha</option>
                {especialidades.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Profissional" dica="Deixe em branco para aceitar qualquer um.">
              <select value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)} disabled={!especialidade}>
                <option value="">Qualquer profissional</option>
                {daEspecialidade.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Campo>
          </div>
          <div className="formulario__linha">
            <Campo rotulo="Aceita a partir de"><input type="date" min={hoje()} value={desde} onChange={(e) => setDesde(e.target.value)} required /></Campo>
            <Campo rotulo="Até" erro={desde > ate ? 'Deve ser depois do início.' : null}><input type="date" min={desde} value={ate} onChange={(e) => setAte(e.target.value)} required /></Campo>
          </div>
          <Campo rotulo="Observação" dica="Opcional. Por exemplo: só pela manhã.">
            <input value={observacao} maxLength={300} onChange={(e) => setObservacao(e.target.value)} />
          </Campo>
        </fieldset>

        {erro && <Aviso tom="perigo">{erro}</Aviso>}
      </form>
    </Sobreposicao>
  );
}
