import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, mock, test } from 'node:test';
import { funcionarioDe, podeExecutar, type Acao, type IdentidadeAcesso } from '@clinica/eventos';

/**
 * Conformidade com a matriz de acesso (docs/matriz-acesso.md): cada rota da equipe, para cada perfil
 * de funcionário, libera ou nega exatamente o que a matriz diz, inclusive sobre de quem é o registro.
 * Sem banco: a consulta buscada e as listas são simuladas; o resto do que passa da autorização falha no banco (500).
 */
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const DONO_DA_CONSULTA: Record<string, string> = { 'consulta-de-p1': P1, 'consulta-de-p2': P2 };
const IDENTIDADES: Record<string, IdentidadeAcesso> = {
  administrador: { id: 'u-admin', nome: 'Admin', perfil: 'administrador', profissionalId: null },
  gerente: { id: 'u-gerente', nome: 'Gerência', perfil: 'gerente', profissionalId: null },
  recepcionista: { id: 'u-recepcao', nome: 'Recepção', perfil: 'recepcionista', profissionalId: null },
  profissional: { id: 'u-medico', nome: 'Médico', perfil: 'profissional', profissionalId: P1 },
};

interface Rota { acao: Acao; metodo: string; caminho: (dono: string) => string; corpo?: unknown; porRegistro?: boolean }
const consulta = (sufixo = '') => (dono: string) => `/consultas/consulta-de-${dono === P1 ? 'p1' : 'p2'}${sufixo}`;
const profissional = (sufixo = '') => (dono: string) => `/profissionais/${dono}${sufixo}`;
const fixa = (caminho: string) => () => caminho;
const ROTAS: Rota[] = [
  { acao: 'consulta.ver', metodo: 'GET', caminho: fixa('/consultas') },
  { acao: 'consulta.ver', metodo: 'GET', caminho: fixa('/consultas/grade?data=2030-01-07') },
  { acao: 'consulta.ver', metodo: 'GET', caminho: consulta(), porRegistro: true },
  { acao: 'agenda.verHorarios', metodo: 'GET', caminho: fixa(`/consultas/horarios-disponiveis?profissionalId=${P1}&data=2030-01-07`) },
  { acao: 'consulta.agendar', metodo: 'POST', caminho: fixa('/consultas'), corpo: {} },
  { acao: 'consulta.remarcar', metodo: 'PATCH', caminho: consulta(), corpo: {}, porRegistro: true },
  { acao: 'consulta.cancelar', metodo: 'DELETE', caminho: consulta(), porRegistro: true },
  { acao: 'consulta.confirmar', metodo: 'PATCH', caminho: consulta('/status'), corpo: { status: 'confirmada' }, porRegistro: true },
  { acao: 'consulta.registrarChegada', metodo: 'PATCH', caminho: consulta('/chegada'), corpo: { chegou: true }, porRegistro: true },
  { acao: 'filaEspera.gerenciar', metodo: 'GET', caminho: fixa('/fila-espera') },
  { acao: 'consulta.registrarAtendimento', metodo: 'PATCH', caminho: consulta('/status'), corpo: { status: 'concluida' }, porRegistro: true },
  { acao: 'consulta.registrarAtendimento', metodo: 'PATCH', caminho: consulta('/status'), corpo: { status: 'falta' }, porRegistro: true },
  { acao: 'profissional.ver', metodo: 'GET', caminho: fixa('/profissionais') },
  { acao: 'profissional.ver', metodo: 'GET', caminho: profissional(), porRegistro: true },
  { acao: 'profissional.ver', metodo: 'GET', caminho: profissional('/disponibilidade'), porRegistro: true },
  { acao: 'profissional.gerenciar', metodo: 'POST', caminho: fixa('/profissionais'), corpo: {} },
  { acao: 'profissional.gerenciar', metodo: 'PATCH', caminho: profissional(), corpo: {}, porRegistro: true },
  { acao: 'profissional.gerenciar', metodo: 'PATCH', caminho: profissional('/status'), corpo: {}, porRegistro: true },
  { acao: 'profissional.definirDisponibilidade', metodo: 'PUT', caminho: profissional('/disponibilidade'), corpo: { intervalos: [] }, porRegistro: true },
  { acao: 'indicadores.ver', metodo: 'GET', caminho: fixa('/indicadores/resumo') },
  { acao: 'indicadores.ver', metodo: 'GET', caminho: fixa('/indicadores/consultas') },
  { acao: 'integracao.verEventos', metodo: 'GET', caminho: fixa('/eventos') },
];

let base = '';
let servidor: Server;
before(async () => {
  // A configuração exige RABBITMQ_URL ao ser carregada; nenhuma conexão é aberta neste teste.
  process.env.RABBITMQ_URL ??= 'amqp://teste:teste@localhost:5672';
  // URL inválida de propósito: o Prisma recusa na hora, e nenhuma rota liberada lê ou grava dados reais.
  process.env.DATABASE_URL = 'sem-banco://';
  const { prisma } = await import('../src/db');
  mock.method(console, 'error', () => {}); // as rotas liberadas falham no banco ausente, de propósito
  (prisma.consulta as { findUnique: unknown }).findUnique = async ({ where }: { where: { id: string } }) =>
    DONO_DA_CONSULTA[where.id] ? { id: where.id, profissionalId: DONO_DA_CONSULTA[where.id], idPaciente: null, vinculoPacientePendente: false } : null;
  // As listas devolvem o filtro recebido, para conferir o alcance aplicado.
  (prisma.consulta as { findMany: unknown }).findMany = async (args: { where?: unknown }) => [{ filtro: args.where ?? {} }];
  (prisma.profissional as { findMany: unknown }).findMany = async (args: { where?: unknown }) => [{ filtro: args.where ?? {} }];
  const { criarApp } = await import('../src/app');
  servidor = criarApp((authorization) => IDENTIDADES[authorization?.replace('Bearer ', '') ?? ''] ?? null).listen(0);
  await new Promise((resolve) => servidor.once('listening', resolve));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((resolve) => servidor.close(() => resolve())));

/** Negado = 403, ou 404 quando a rota esconde o registro de outro profissional. */
async function liberado(perfil: string, rota: Rota, dono: string) {
  const caminho = rota.caminho(dono);
  const resposta = await fetch(`${base}${caminho}`, {
    method: rota.metodo,
    headers: { Authorization: `Bearer ${perfil}`, 'Content-Type': 'application/json' },
    ...(rota.corpo === undefined ? {} : { body: JSON.stringify(rota.corpo) }),
  });
  assert.notEqual(resposta.status, 401, `${perfil} ${rota.metodo} ${caminho}: a identidade foi aceita`);
  return resposta.status !== 403 && resposta.status !== 404;
}

test('matriz de acesso: as rotas do Agendamento liberam e negam o que a matriz define para cada perfil', async () => {
  const divergencias: string[] = [];
  for (const [perfil, identidade] of Object.entries(IDENTIDADES)) {
    const funcionario = funcionarioDe(identidade)!;
    for (const rota of ROTAS) {
      for (const dono of rota.porRegistro ? [P1, P2] : [P1]) {
        const chave = `${perfil} ${rota.metodo} ${rota.caminho(dono).split('?')[0]}`;
        const esperado = podeExecutar(funcionario, rota.acao, { profissionalId: dono });
        const obtido = await liberado(perfil, rota, dono);
        if (obtido !== esperado) divergencias.push(`${chave} [${rota.acao}${rota.corpo ? ` ${JSON.stringify(rota.corpo)}` : ''}]: matriz ${esperado ? 'libera' : 'nega'}, serviço ${obtido ? 'libera' : 'nega'}`);
      }
    }
  }
  assert.deepEqual(divergencias, []);
});

test('matriz de acesso: com alcance "próprios" as listas trazem só os registros do profissional; com "equipe", todos', async () => {
  const filtro = async (perfil: string, caminho: string) => {
    const resposta = await fetch(`${base}${caminho}`, { headers: { Authorization: `Bearer ${perfil}` } });
    assert.equal(resposta.status, 200, `${perfil} ${caminho}`);
    return ((await resposta.json()) as { filtro: unknown }[])[0]?.filtro;
  };
  for (const perfil of ['administrador', 'gerente', 'recepcionista']) {
    assert.deepEqual(await filtro(perfil, '/consultas'), {}, perfil);
    assert.deepEqual(await filtro(perfil, '/profissionais'), {}, perfil);
  }
  assert.deepEqual(await filtro('profissional', '/consultas'), { profissionalId: P1 });
  assert.deepEqual(await filtro('profissional', '/profissionais'), { id: P1 });
});
