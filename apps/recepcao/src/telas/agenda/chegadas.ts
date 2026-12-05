import { useState } from 'react';
import { motivo, tipoDaFalha } from '../../api/cliente';
import { agendamento } from '../../api/servicos';
import type { Consulta } from '../../api/tipos';

/** US-31: check-in pedido nesta tela. Registrar de novo não muda nada no servidor, então repetir é seguro. */
export type EstadoChegada = { fase: 'enviando' } | { fase: 'erro'; mensagem: string };

export function useChegadas() {
  const [estados, setEstados] = useState<ReadonlyMap<string, EstadoChegada>>(new Map());
  const definir = (id: string, e: EstadoChegada | null) => setEstados((atual) => {
    const novo = new Map(atual);
    if (e) novo.set(id, e); else novo.delete(id);
    return novo;
  });

  const registrar = async (consulta: Consulta, chegou: boolean, depois: () => Promise<unknown>) => {
    if (estados.get(consulta.id)?.fase === 'enviando') return;
    definir(consulta.id, { fase: 'enviando' });
    try {
      await agendamento.registrarChegada(consulta.id, chegou);
      definir(consulta.id, null);
    } catch (erro) {
      definir(consulta.id, {
        fase: 'erro',
        mensagem: tipoDaFalha(erro) === 'incerta'
          ? 'O Agendamento não respondeu. A agenda mostra o resultado na próxima atualização; pode tentar de novo.'
          : `O check-in não foi registrado: ${motivo(erro)}.`,
      });
    }
    await depois();
  };

  return { estado: (c: Consulta) => estados.get(c.id), registrar };
}
