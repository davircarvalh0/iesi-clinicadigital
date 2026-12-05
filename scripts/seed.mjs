// Seed da demonstração: popula a clínica com dados FICTÍCIOS passando pela API (via gateway da recepção),
// então eventos, pacientes no Cadastro e lembretes na Notificação são gerados de verdade.
//
// Roda sozinho no `docker compose up` (serviço `seed`, quando SEED_DEMO=true) ou à mão:
//   npm run seed            (com o compose no ar; lê ADMIN_EMAIL, ADMIN_SENHA e SEED_SENHA do .env)
//
// Idempotente: profissionais, contas e pacientes são criados só se faltarem; a agenda só é gravada
// quando ainda não há consultas da carga. A saída não mostra CPF, telefone nem senha.
import { cpfFicticio, telefoneFicticio } from './dados-demo.mjs';

if (process.env.SEED_DEMO === 'false') {
  console.log('[seed] SEED_DEMO=false: nada a fazer.');
  process.exit(0);
}

const BASE = (process.env.SEED_BASE_URL ?? `http://localhost:${process.env.RECEPCAO_PORTA ?? 8080}`).replace(/\/$/, '');
const { ADMIN_EMAIL, ADMIN_SENHA, SEED_SENHA } = process.env;
if (!ADMIN_EMAIL || !ADMIN_SENHA) throw new Error('[seed] Configure ADMIN_EMAIL e ADMIN_SENHA (npm run preparar:acesso).');
if (!SEED_SENHA || SEED_SENHA.length < 12) throw new Error('[seed] Configure SEED_SENHA com 12+ caracteres (npm run preparar:acesso).');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let token;

async function api(caminho, { method = 'GET', body, permitir = [] } = {}) {
  const r = await fetch(`${BASE}/api/${caminho}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
  });
  const dados = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok && !permitir.includes(r.status)) throw new Error(`${method} /api/${caminho}: HTTP ${r.status} ${JSON.stringify(dados)}`);
  return { status: r.status, dados };
}

async function aguardar(descricao, verificar, prazoMs = 120_000) {
  const limite = Date.now() + prazoMs;
  let ultimoErro;
  while (Date.now() < limite) {
    try { const v = await verificar(); if (v) return v; } catch (e) { ultimoErro = e; }
    await esperar(1000);
  }
  throw new Error(`[seed] Tempo esgotado: ${descricao}${ultimoErro ? ` (${ultimoErro.message})` : ''}`);
}

// ---------- dados ----------
const PROFISSIONAIS = [
  { nome: 'Dra. Ana Exemplo', especialidade: 'Cardiologia', email: 'ana@clinica.local' },
  { nome: 'Dr. Paulo Exemplo', especialidade: 'Pediatria', email: 'paulo@clinica.local' },
  { nome: 'Dra. Carla Exemplo', especialidade: 'Clínica geral', email: 'carla@clinica.local' },
  { nome: 'Dr. Rafael Exemplo', especialidade: 'Dermatologia', email: 'rafael@clinica.local' },
];
// Segunda a sexta, 08:00–12:00 e 14:00–18:00, consultas de 30 min.
const GRADE = [1, 2, 3, 4, 5].flatMap((diaSemana) => [{ diaSemana, inicio: '08:00', fim: '12:00' }, { diaSemana, inicio: '14:00', fim: '18:00' }]);

const PACIENTES = [
  ['Maria Exemplo Albuquerque', '1958-03-12', 'Unimed'],
  ['Davi Exemplo Barbosa', '2019-07-02', 'Hapvida'],
  ['João Exemplo Cavalcanti', '1983-11-25', null],
  ['Lúcia Exemplo Santos', '1971-05-30', 'Bradesco Saúde'],
  ['Severino Exemplo Neto', '1949-01-08', null],
  ['Ana Clara Exemplo Lima', '2016-09-14', 'Unimed'],
  ['Pedro Exemplo Moura', '1990-02-19', 'SulAmérica'],
  ['Beatriz Exemplo Rocha', '1999-12-03', null],
  ['Carlos Exemplo Freitas', '1965-08-21', 'Hapvida'],
  ['Fernanda Exemplo Dias', '1987-04-10', 'Amil'],
  ['Gustavo Exemplo Pires', '1978-10-16', null],
  ['Helena Exemplo Costa', '2002-06-27', 'Unimed'],
].map(([nome, nascimento, convenio], i) => ({
  nome, nascimento, convenio, cpf: cpfFicticio(i + 1), telefone: telefoneFicticio(i + 1),
  email: `${nome.split(' ')[0].normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()}.paciente${i + 1}@exemplo.invalid`,
}));
const SEM_AUTORIZACAO = new Set([PACIENTES[2].cpf]); // João: lembrete bloqueado de propósito (US-14)
const NA_FILA = [PACIENTES[10], PACIENTES[11]];       // Gustavo e Helena só na fila de espera
const COM_CONSULTA = PACIENTES.filter((p) => !NA_FILA.includes(p));

const CONTAS = [
  { nome: 'Rita Exemplo Recepção', email: 'recepcao@clinica.local', perfil: 'recepcionista' },
  ...PROFISSIONAIS.map((p) => ({ nome: p.nome, email: p.email, perfil: 'profissional', profissional: p.nome })),
  { nome: PACIENTES[0].nome, email: 'maria@clinica.local', perfil: 'paciente', cpf: PACIENTES[0].cpf },
];

const hojeNaClinica = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());
const diaNaClinica = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date(iso));
const somarDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// ---------- execução ----------
await aguardar(`serviços respondendo em ${BASE}`, async () => {
  for (const s of ['agendamento', 'notificacao', 'cadastro']) await api(`${s}/saude`);
  return true;
});
token = (await api('cadastro/usuarios/login', { method: 'POST', body: { email: ADMIN_EMAIL, senha: ADMIN_SENHA } })).dados.token;

// 1. Profissionais e grade semanal
const existentes = (await api('agendamento/profissionais')).dados;
const profissionais = new Map();
let criadosProf = 0;
for (const p of PROFISSIONAIS) {
  let atual = existentes.find((e) => e.nome === p.nome);
  if (!atual) {
    atual = (await api('agendamento/profissionais', { method: 'POST', body: { nome: p.nome, especialidade: p.especialidade, duracaoConsultaMinutos: 30 } })).dados;
    await api(`agendamento/profissionais/${atual.id}/disponibilidade`, { method: 'PUT', body: { intervalos: GRADE } });
    criadosProf += 1;
  }
  profissionais.set(p.nome, atual);
}

// 2. Agenda: consultas nos próximos 14 dias, em horários livres de verdade
const cpfsCarga = new Set(PACIENTES.map((p) => p.cpf));
const jaTemAgenda = (await api('agendamento/consultas')).dados.some((c) => cpfsCarga.has(c.pacienteCpf));
const resumoAgenda = { criadas: 0, confirmadas: 0, canceladas: 0, remarcadas: 0, checkins: 0 };
if (!jaTemAgenda) {
  const hoje = hojeNaClinica();
  const criadas = [];
  let indice = 0;
  for (const [i, p] of PROFISSIONAIS.entries()) {
    const prof = profissionais.get(p.nome);
    const { horarios } = (await api(`agendamento/consultas/horarios-disponiveis?profissionalId=${prof.id}&data=${hoje}&dias=14`)).dados;
    // Espalha: hoje entra um horário com ao menos 1 h de folga (dá para confirmar e fazer check-in);
    // nos dias úteis seguintes, um horário por dia, variando a hora entre dias e profissionais.
    const deHoje = horarios.find((h) => diaNaClinica(h) === hoje && Date.parse(h) > Date.now() + 3_600_000);
    const porDia = Map.groupBy(horarios.filter((h) => diaNaClinica(h) !== hoje), diaNaClinica);
    const escolhidos = [
      ...(deHoje ? [deHoje] : []),
      ...[...porDia.values()].map((doDia, k) => doDia[(i * 3 + k * 5) % doDia.length]),
    ].slice(0, 10);
    for (const inicio of escolhidos) {
      // 409 = o paciente da vez já tem consulta nesse horário com outro profissional: tenta o próximo.
      for (let tentativa = 0; tentativa < COM_CONSULTA.length; tentativa++) {
        const paciente = COM_CONSULTA[indice++ % COM_CONSULTA.length];
        const { status, dados } = await api('agendamento/consultas', {
          method: 'POST', permitir: [409],
          body: { nome: paciente.nome, cpf: paciente.cpf, telefone: paciente.telefone, profissional: p.nome, especialidade: p.especialidade, inicio },
        });
        if (status === 201) { criadas.push(dados); break; }
      }
    }
  }
  resumoAgenda.criadas = criadas.length;

  // Estados variados: algumas confirmadas, duas canceladas, uma remarcada e check-in de quem é atendido hoje.
  const doDia = criadas.filter((c) => diaNaClinica(c.inicio) === hoje);
  const futuras = criadas.filter((c) => !doDia.includes(c));
  for (const c of doDia) {
    await api(`agendamento/consultas/${c.id}/status`, { method: 'PATCH', body: { status: 'confirmada' } });
    await api(`agendamento/consultas/${c.id}/chegada`, { method: 'PATCH', body: { chegou: true } });
    resumoAgenda.confirmadas += 1; resumoAgenda.checkins += 1;
  }
  for (const [n, c] of futuras.entries()) {
    if (n % 3 === 0) {
      await api(`agendamento/consultas/${c.id}/status`, { method: 'PATCH', body: { status: 'confirmada' } });
      resumoAgenda.confirmadas += 1;
    }
  }
  const aCancelar = futuras.filter((_, n) => n % 3 !== 0).slice(-2);
  for (const c of aCancelar) {
    // Espera o lembrete existir para o cancelamento seguir o caminho normal (programado → cancelado).
    await aguardar('lembrete da consulta a cancelar', async () => (await api(`notificacao/lembretes?consulta=${c.id}`)).dados.length > 0);
    await api(`agendamento/consultas/${c.id}`, { method: 'DELETE' });
    resumoAgenda.canceladas += 1;
  }
  const aRemarcar = futuras.find((c, n) => n % 3 !== 0 && !aCancelar.includes(c));
  if (aRemarcar) {
    const prof = [...profissionais.values()].find((p) => p.id === aRemarcar.profissionalId);
    const { horarios } = (await api(`agendamento/consultas/horarios-disponiveis?profissionalId=${prof.id}&data=${somarDias(hojeNaClinica(), 15)}&dias=7`)).dados;
    if (horarios[0]) {
      await api(`agendamento/consultas/${aRemarcar.id}`, { method: 'PATCH', body: { inicio: horarios[0] } });
      resumoAgenda.remarcadas += 1;
    }
  }
}

// 3. Pacientes no Cadastro (chegam pelo evento da consulta): contato completo e autorização de WhatsApp
const idPorCpf = new Map();
for (const p of COM_CONSULTA) {
  const paciente = await aguardar('paciente no cadastro mestre', async () =>
    (await api(`cadastro/pacientes?busca=${p.cpf}`)).dados.pacientes?.[0]);
  idPorCpf.set(p.cpf, paciente.id);
  const detalhe = (await api(`cadastro/pacientes/${paciente.id}`)).dados;
  if (!detalhe.email) {
    await api(`cadastro/pacientes/${paciente.id}`, {
      method: 'PATCH', body: { email: p.email, nascimento: p.nascimento, convenio: p.convenio, canalPreferido: 'whatsapp', revisao: detalhe.revisao },
    });
  }
  if (!SEM_AUTORIZACAO.has(p.cpf) && detalhe.autorizacoes?.find((a) => a.canal === 'whatsapp')?.situacao === 'sem_registro') {
    await api(`cadastro/pacientes/${paciente.id}/autorizacoes`, { method: 'POST', body: { canal: 'whatsapp', situacao: 'autorizado', origem: 'presencial' } });
  }
}

// 4. Fila de espera
const fila = (await api('agendamento/fila-espera')).dados;
let naFila = 0;
for (const [n, p] of NA_FILA.entries()) {
  if (fila.some((f) => f.cpf === p.cpf || f.pacienteCpf === p.cpf)) continue;
  const prof = PROFISSIONAIS[n === 0 ? 3 : 0];
  await api('agendamento/fila-espera', {
    method: 'POST',
    body: { nome: p.nome, cpf: p.cpf, telefone: p.telefone, especialidade: prof.especialidade, desde: hojeNaClinica(), ate: somarDias(hojeNaClinica(), 21) },
  });
  naFila += 1;
}

// 5. Contas de acesso (todas com SEED_SENHA)
const usuarios = (await api('cadastro/usuarios')).dados;
let contasCriadas = 0;
for (const c of CONTAS) {
  if (usuarios.some((u) => u.email === c.email)) continue;
  const body = { nome: c.nome, email: c.email, senha: SEED_SENHA, perfil: c.perfil };
  if (c.profissional) body.profissionalId = profissionais.get(c.profissional).id;
  if (c.cpf) body.pacienteId = idPorCpf.get(c.cpf);
  await api('cadastro/usuarios', { method: 'POST', body });
  contasCriadas += 1;
}

// 6. Resumo (só contagens)
const consultas = (await api('agendamento/consultas')).dados;
const lembretes = (await api('notificacao/lembretes')).dados;
const contar = (itens, campo) => Object.entries(itens.reduce((a, i) => ({ ...a, [i[campo]]: (a[i[campo]] ?? 0) + 1 }), {}))
  .sort().map(([k, v]) => `${k}=${v}`).join(', ') || 'nenhum';
console.log([
  `[seed] ${jaTemAgenda ? 'Agenda já populada: nada regravado.' : `Agenda gravada: ${resumoAgenda.criadas} consultas (${resumoAgenda.confirmadas} confirmadas, ${resumoAgenda.canceladas} canceladas, ${resumoAgenda.remarcadas} remarcada, ${resumoAgenda.checkins} check-in hoje).`}`,
  `[seed] Criados agora: ${criadosProf} profissional(is), ${contasCriadas} conta(s), ${naFila} pedido(s) na fila de espera.`,
  `[seed] Totais: ${consultas.length} consultas [${contar(consultas, 'status')}]; ${lembretes.length} lembretes [${contar(lembretes, 'status')}].`,
  `[seed] Contas (senha = SEED_SENHA do .env): ${CONTAS.map((c) => `${c.email} (${c.perfil})`).join(', ')}.`,
].join('\n'));
