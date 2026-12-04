// US-31: agenda da clínica. Grade de horários livres, ocupados e bloqueados a partir da disponibilidade.
import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { test } from 'node:test';

const projeto = process.env.COMPOSE_PROJECT_NAME;
if (!projeto || projeto === 'iesi-clinicadigital' || process.env.TEST_CONTROLS !== 'true') throw new Error('Execute exclusivamente no Compose isolado de testes.');
const base = process.env.TEST_BASE_URL ?? 'http://localhost:8080';

async function api(rota, { token, body, method = body === undefined ? 'GET' : 'POST' } = {}) {
  const r = await fetch(`${base}/api/${rota}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000) });
  return { status: r.status, dados: r.status === 204 ? null : await r.json().catch(() => null) };
}
async function entrar(email, senha) {
  const r = await api('cadastro/usuarios/login', { body: { email, senha } });
  assert.equal(r.status, 200); return r.dados.token;
}
async function usuario(admin, perfil, profissionalId) {
  const email = `${randomUUID()}@teste.invalid`, senha = randomBytes(18).toString('base64url');
  assert.equal((await api('cadastro/usuarios', { token: admin, body: { nome: `Teste ${perfil}`, email, senha, perfil, ...(profissionalId ? { profissionalId } : {}) } })).status, 201);
  return entrar(email, senha);
}
const cpf = () => `000${String(randomInt(100_000_000)).padStart(8, '0')}`;
/** Próxima segunda-feira daqui a 3+ semanas (AAAA-MM-DD), longe de outras suítes. */
function segundaFutura() {
  const d = new Date(Date.now() + (21 + randomInt(200)) * 86_400_000);
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}
const as = (dia, hhmm) => new Date(`${dia}T${hhmm}:00-03:00`).toISOString();

async function profissionalComManha(admin, especialidade = `Especialidade ${randomUUID().slice(0, 8)}`) {
  const p = (await api('agendamento/profissionais', { token: admin, body: { nome: `Dr. Grade ${randomUUID()}`, especialidade, duracaoConsultaMinutos: 30 } })).dados;
  const r = await api(`agendamento/profissionais/${p.id}/disponibilidade`, { token: admin, method: 'PUT', body: { intervalos: [{ diaSemana: 1, inicio: '08:00', fim: '10:00' }] } });
  assert.equal(r.status, 200);
  return p;
}
const gradeDe = (g, id) => g.profissionais.find((p) => p.profissionalId === id);

test('US-31: grade com horários livres e ocupados, filtrável por profissional e especialidade', async () => {
  const admin = await entrar(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA);
  const p = await profissionalComManha(admin);
  const dia = segundaFutura();
  const marcada = await api('agendamento/consultas', { token: admin, body: { nome: 'Paciente Fictício US31', cpf: cpf(), telefone: '81900000031', profissional: p.nome, especialidade: p.especialidade, inicio: as(dia, '09:00') } });
  assert.equal(marcada.status, 201);

  const r = await api(`agendamento/consultas/grade?data=${dia}&dias=2&profissionalId=${p.id}`, { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.dados.profissionais.length, 1);
  const [segunda, terca] = gradeDe(r.dados, p.id).dias;
  assert.deepEqual(segunda.faixas, [{ inicio: '08:00', fim: '10:00' }]);
  assert.deepEqual(segunda.horarios.map((h) => [h.inicio, h.estado]), [
    [as(dia, '08:00'), 'livre'], [as(dia, '08:30'), 'livre'], [as(dia, '09:00'), 'ocupado'], [as(dia, '09:30'), 'livre'],
  ]);
  assert.deepEqual(segunda.horarios[2].consultas, [marcada.dados.id]);
  assert.deepEqual(segunda.totais, { livre: 3, ocupado: 1, bloqueado: 0 });
  assert.deepEqual(terca.horarios, [], 'terça sem disponibilidade');

  // Mesmo resultado filtrando pela especialidade (sem diferenciar maiúsculas).
  const porEspecialidade = await api(`agendamento/consultas/grade?data=${dia}&especialidade=${encodeURIComponent(p.especialidade.toUpperCase())}`, { token: admin });
  assert.deepEqual(porEspecialidade.dados.profissionais.map((x) => x.profissionalId), [p.id]);

  // Cancelada libera o horário na grade.
  assert.equal((await api(`agendamento/consultas/${marcada.dados.id}`, { token: admin, method: 'DELETE' })).status, 200);
  const depois = await api(`agendamento/consultas/grade?data=${dia}&profissionalId=${p.id}`, { token: admin });
  assert.equal(gradeDe(depois.dados, p.id).dias[0].totais.livre, 4);
});

test('US-31: profissional inativo aparece com horários bloqueados enquanto tiver consultas no período', async () => {
  const admin = await entrar(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA);
  const p = await profissionalComManha(admin);
  const dia = segundaFutura();
  assert.equal((await api('agendamento/consultas', { token: admin, body: { nome: 'Paciente Fictício US31', cpf: cpf(), telefone: '81900000031', profissional: p.nome, especialidade: p.especialidade, inicio: as(dia, '08:00') } })).status, 201);
  assert.equal((await api(`agendamento/profissionais/${p.id}/status`, { token: admin, method: 'PATCH', body: { ativo: false } })).status, 200);

  const g = gradeDe((await api(`agendamento/consultas/grade?data=${dia}&profissionalId=${p.id}`, { token: admin })).dados, p.id);
  assert.equal(g.ativo, false);
  assert.deepEqual(g.dias[0].horarios.map((h) => h.motivo ?? h.estado), ['ocupado', 'inativo', 'inativo', 'inativo']);
  // Em outra semana, sem consultas, o inativo some da grade.
  const outra = new Date(`${dia}T12:00:00Z`); outra.setUTCDate(outra.getUTCDate() + 7);
  const vazia = await api(`agendamento/consultas/grade?data=${outra.toISOString().slice(0, 10)}&profissionalId=${p.id}`, { token: admin });
  assert.equal(vazia.dados.profissionais.length, 0);
});

test('US-31: acesso e validação da grade', async () => {
  const admin = await entrar(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA);
  const [p1, p2] = [await profissionalComManha(admin), await profissionalComManha(admin)];
  const dia = segundaFutura();
  assert.equal((await api(`agendamento/consultas/grade?data=${dia}`)).status, 401);
  assert.equal((await api('agendamento/consultas/grade?data=amanha', { token: admin })).status, 400);
  assert.equal((await api(`agendamento/consultas/grade?data=${dia}&dias=8`, { token: admin })).status, 400);

  const recepcao = await usuario(admin, 'recepcionista');
  assert.equal((await api(`agendamento/consultas/grade?data=${dia}&profissionalId=${p1.id}`, { token: recepcao })).status, 200);

  // O profissional só vê a própria grade, mesmo pedindo a de outro.
  const doP1 = await usuario(admin, 'profissional', p1.id);
  const r = await api(`agendamento/consultas/grade?data=${dia}&profissionalId=${p2.id}`, { token: doP1 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados.profissionais.map((x) => x.profissionalId), [p1.id]);
});

test('US-31: check-in só no dia da consulta; repetir não muda o horário; remarcar desfaz', async (t) => {
  const admin = await entrar(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA);
  const p = (await api('agendamento/profissionais', { token: admin, body: { nome: `Dr. Checkin ${randomUUID()}`, especialidade: 'Teste', duracaoConsultaMinutos: 15 } })).dados;
  const recepcao = await usuario(admin, 'recepcionista');
  const doProfissional = await usuario(admin, 'profissional', p.id);
  const marcar = (inicio) => api('agendamento/consultas', { token: admin, body: { nome: 'Paciente Fictício US31', cpf: cpf(), telefone: '81900000031', profissional: p.nome, especialidade: p.especialidade, inicio } });
  const chegada = (id, chegou, token = recepcao) => api(`agendamento/consultas/${id}/chegada`, { token, method: 'PATCH', body: { chegou } });

  const outroDia = (await marcar(as(segundaFutura(), '10:00'))).dados;
  assert.equal((await chegada(outroDia.id, true)).status, 409, 'fora do dia da consulta');

  // Hoje, daqui a 20 min (no fuso da clínica). Perto da meia-noite não há "hoje" seguro.
  const inicio = new Date(Date.now() + 20 * 60_000);
  const diaClinica = (d) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
  if (diaClinica(inicio) !== diaClinica(new Date()) || diaClinica(new Date(inicio.getTime() + 40 * 60_000)) !== diaClinica(inicio)) { t.skip('perto da meia-noite'); return; }
  const hojeC = (await marcar(inicio.toISOString())).dados;

  assert.equal((await chegada(hojeC.id, true, doProfissional)).status, 403, 'check-in é da recepção');
  const r1 = await chegada(hojeC.id, true);
  assert.equal(r1.status, 200); assert.ok(r1.dados.chegadaEm); assert.equal(r1.dados.status, 'agendada', 'a situação não muda');
  const r2 = await chegada(hojeC.id, true);
  assert.equal(r2.dados.chegadaEm, r1.dados.chegadaEm, 'registrar de novo não muda o horário');
  assert.equal((await chegada(hojeC.id, false)).dados.chegadaEm, null, 'desfazer');

  await chegada(hojeC.id, true);
  const remarcada = await api(`agendamento/consultas/${hojeC.id}`, { token: admin, method: 'PATCH', body: { inicio: new Date(inicio.getTime() + 30 * 60_000).toISOString() } });
  assert.equal(remarcada.status, 200); assert.equal(remarcada.dados.chegadaEm, null, 'remarcar desfaz o check-in');

  assert.equal((await api(`agendamento/consultas/${hojeC.id}`, { token: admin, method: 'DELETE' })).status, 200);
  assert.equal((await chegada(hojeC.id, true)).status, 409, 'cancelada não recebe check-in');
});

test('US-31: fila de espera: incluir, compatíveis, agendar tira da fila, remover', async () => {
  const admin = await entrar(process.env.ADMIN_EMAIL, process.env.ADMIN_SENHA);
  const especialidade = `Fila ${randomUUID().slice(0, 8)}`;
  const [p1, p2] = [await profissionalComManha(admin, especialidade), await profissionalComManha(admin, especialidade)];
  const dia = segundaFutura();
  const fim = new Date(`${dia}T12:00:00Z`); fim.setUTCDate(fim.getUTCDate() + 4);
  const ate = fim.toISOString().slice(0, 10);
  const pacienteCpf = cpf();
  const pedido = (extra = {}) => ({ nome: 'Paciente Fictício Fila', cpf: pacienteCpf, telefone: '81900000032', especialidade, desde: dia, ate, ...extra });

  const doProfissional = await usuario(admin, 'profissional', p1.id);
  assert.equal((await api('agendamento/fila-espera', { token: doProfissional })).status, 403, 'fila é da recepção');
  assert.equal((await api('agendamento/fila-espera', { token: admin, body: pedido({ ate: '2020-01-01', desde: '2020-01-01' }) })).status, 400, 'período encerrado');

  const qualquer = await api('agendamento/fila-espera', { token: admin, body: pedido({ observacao: 'só pela manhã' }) });
  assert.equal(qualquer.status, 201);
  assert.equal((await api('agendamento/fila-espera', { token: admin, body: pedido() })).status, 409, 'mesmo paciente e especialidade');
  const soP2 = await api('agendamento/fila-espera', { token: admin, body: pedido({ cpf: cpf(), profissionalId: p2.id }) });
  assert.equal(soP2.status, 201);

  const compat = async (prof, data) => (await api(`agendamento/fila-espera/compativeis?profissionalId=${prof.id}&data=${data}`, { token: admin })).dados.map((x) => x.id);
  assert.deepEqual(await compat(p1, dia), [qualquer.dados.id], 'p1 só atende o pedido sem profissional');
  assert.deepEqual(await compat(p2, dia), [qualquer.dados.id, soP2.dados.id], 'do mais antigo para o mais novo');
  const depois = new Date(`${ate}T12:00:00Z`); depois.setUTCDate(depois.getUTCDate() + 1);
  assert.deepEqual(await compat(p1, depois.toISOString().slice(0, 10)), [], 'fora do período');

  // Agendar com o pedido de outro paciente é recusado e nada é gravado.
  const marcar = (body) => api('agendamento/consultas', { token: admin, body: { telefone: '81900000032', nome: 'Paciente Fictício Fila', profissional: p1.nome, especialidade, ...body } });
  assert.equal((await marcar({ cpf: cpf(), inicio: as(dia, '08:00'), idPedidoEspera: qualquer.dados.id })).status, 400);
  // Agendar a partir do pedido tira da fila na mesma transação.
  const consulta = await marcar({ cpf: pacienteCpf, inicio: as(dia, '08:00'), idPedidoEspera: qualquer.dados.id });
  assert.equal(consulta.status, 201);
  const aguardando = (await api('agendamento/fila-espera', { token: admin })).dados.map((x) => x.id);
  assert.ok(!aguardando.includes(qualquer.dados.id)); assert.ok(aguardando.includes(soP2.dados.id));
  assert.equal((await marcar({ cpf: pacienteCpf, inicio: as(dia, '09:00'), idPedidoEspera: qualquer.dados.id })).status, 409, 'pedido já atendido');

  assert.equal((await api(`agendamento/fila-espera/${soP2.dados.id}`, { token: admin, method: 'DELETE' })).status, 200);
  assert.equal((await api(`agendamento/fila-espera/${soP2.dados.id}`, { token: admin, method: 'DELETE' })).status, 200, 'remover de novo não falha');
  assert.deepEqual(await compat(p2, dia), []);
});
