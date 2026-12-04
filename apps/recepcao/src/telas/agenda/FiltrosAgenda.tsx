import { X } from 'lucide-react';
import type { Profissional, StatusConsulta } from '../../api/tipos';
import { filtroAtivo, NOME_SITUACAO, SITUACOES_CONSULTA, VISOES, type FiltroAgenda, type Visao } from '../../dominio/agenda';

interface Props {
  visao: Visao;
  filtro: FiltroAgenda;
  profissionais: Profissional[] | undefined;
  /** Quantas consultas de cada situação há no período visível (já filtrado por profissional e especialidade). */
  contagem: Record<StatusConsulta, number> | null;
  aoMudarVisao: (visao: Visao) => void;
  aoMudarFiltro: (filtro: FiltroAgenda) => void;
}

export function FiltrosAgenda({ visao, filtro, profissionais, contagem, aoMudarVisao, aoMudarFiltro }: Props) {
  const especialidades = [...new Set((profissionais ?? []).map((p) => p.especialidade))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  // Escolhida uma especialidade, a lista de profissionais mostra só quem a atende.
  const visiveis = (profissionais ?? []).filter((p) => !filtro.especialidade || p.especialidade === filtro.especialidade);
  const alternar = (s: StatusConsulta) => aoMudarFiltro({
    ...filtro,
    situacoes: filtro.situacoes.includes(s) ? filtro.situacoes.filter((x) => x !== s) : [...filtro.situacoes, s],
  });

  return (
    <div className="filtros filtros--agenda">
      <div className="filtros__linha">
        <div className="segmentado" role="group" aria-label="Visão da agenda">
          {VISOES.map((v) => (
            <button key={v.id} type="button" aria-pressed={visao === v.id}
              className={`segmentado__item ${visao === v.id ? 'segmentado__item--ativo' : ''}`} onClick={() => aoMudarVisao(v.id)}>
              {v.nome}
            </button>
          ))}
        </div>
        <label className="filtro-select">
          <span className="filtro-select__rotulo">Especialidade:</span>
          <select value={filtro.especialidade}
            onChange={(e) => {
              const especialidade = e.target.value;
              const prof = profissionais?.find((p) => p.id === filtro.profissionalId);
              aoMudarFiltro({ ...filtro, especialidade, profissionalId: prof && especialidade && prof.especialidade !== especialidade ? '' : filtro.profissionalId });
            }}>
            <option value="">Todas</option>
            {especialidades.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
        <label className="filtro-select">
          <span className="filtro-select__rotulo">Profissional:</span>
          <select value={filtro.profissionalId} onChange={(e) => aoMudarFiltro({ ...filtro, profissionalId: e.target.value })}>
            <option value="">Todos</option>
            {visiveis.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.ativo ? '' : ' (inativo)'}</option>)}
          </select>
        </label>
        {filtroAtivo(filtro) && (
          <button type="button" className="botao botao--quieto botao--pequeno" onClick={() => aoMudarFiltro({ profissionalId: '', especialidade: '', situacoes: [] })}>
            <X size={16} aria-hidden="true" /> Limpar filtros
          </button>
        )}
      {visao !== 'turno' && (
        <div className="fichas" role="group" aria-label="Situação da consulta">
          {SITUACOES_CONSULTA.map((s) => {
            const ativo = filtro.situacoes.includes(s);
            return (
              <button key={s} type="button" aria-pressed={ativo} className={`ficha-filtro ficha-filtro--${NOME_SITUACAO[s].tom} ${ativo ? 'ficha-filtro--ativa' : ''}`} onClick={() => alternar(s)}>
                {NOME_SITUACAO[s].filtro}<span className="ficha-filtro__qtd">{contagem ? contagem[s] : '…'}</span>
              </button>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}
