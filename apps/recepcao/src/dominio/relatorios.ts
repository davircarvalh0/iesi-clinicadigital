import { dataDaChave, hoje, somarDias } from './datas';

export type PeriodoRelatorio = 'semana' | 'mes' | 'mesPassado' | 'personalizado';
export const PERIODOS_RELATORIO: Record<PeriodoRelatorio, string> = {
  semana: 'Últimos 7 dias',
  mes: 'Este mês',
  mesPassado: 'Mês passado',
  personalizado: 'Escolher datas',
};

const ultimoDiaDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);

/** Intervalo (AAAA-MM-DD, inclusive) de cada período pronto, contado a partir de `dia` (hoje na clínica). */
export function intervaloDoPeriodo(periodo: Exclude<PeriodoRelatorio, 'personalizado'>, dia = hoje()): { de: string; ate: string } {
  const [ano, mes] = dia.split('-').map(Number);
  if (periodo === 'semana') return { de: somarDias(dia, -6), ate: dia };
  if (periodo === 'mes') return { de: `${dia.slice(0, 8)}01`, ate: ultimoDiaDoMes(ano, mes) };
  const anterior = mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
  return { de: `${anterior.ano}-${String(anterior.mes).padStart(2, '0')}-01`, ate: ultimoDiaDoMes(anterior.ano, anterior.mes) };
}

const fData = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: 'numeric', month: 'short', year: 'numeric' });
const formatar = (chave: string) => fData.format(dataDaChave(chave)).replace(/\./g, '').replace(/ de /g, ' ');

export function textoPeriodo({ de, ate }: { de: string; ate: string }): string {
  return de === ate ? formatar(de) : `${formatar(de)} a ${formatar(ate)}`;
}
