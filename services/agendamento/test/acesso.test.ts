import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import express from 'express';
import type { IdentidadeAcesso } from '@clinica/eventos';
import { exigir, somentePaciente } from '../src/http/acesso';
import { tratarErros } from '../src/http/erros';

const MEDICO: IdentidadeAcesso = { id: 'u-medico', nome: 'Médico', perfil: 'profissional', profissionalId: 'p1' };
const RECEPCAO: IdentidadeAcesso = { id: 'u-recepcao', nome: 'Recepção', perfil: 'recepcionista', profissionalId: null };
const PACIENTE: IdentidadeAcesso = { id: 'u-paciente', nome: 'Paciente', perfil: 'paciente', profissionalId: null, pacienteId: 'pac1' };
// Permissões individuais, como chegam da sessão central: atendente sem remarcar; médico que remarca as próprias.
const ATENDENTE_SEM_REMARCAR: IdentidadeAcesso = { ...RECEPCAO, id: 'u-atendente', excecoes: { 'consulta.remarcar': 'negado' } };
const MEDICO_QUE_REMARCA: IdentidadeAcesso = { ...MEDICO, id: 'u-medico2', excecoes: { 'consulta.remarcar': 'proprios' } };
const QUEM: Record<string, IdentidadeAcesso> = { medico: MEDICO, recepcao: RECEPCAO, paciente: PACIENTE, atendente: ATENDENTE_SEM_REMARCAR, medico2: MEDICO_QUE_REMARCA };

let base = '';
let servidor: Server;
before(async () => {
  const app = express();
  app.use((req, res, next) => { res.locals.usuario = QUEM[String(req.headers['x-quem'])]; next(); });
  const ok = (_req: express.Request, res: express.Response) => { res.json({ alcance: res.locals.alcance ?? null }); };
  // consulta.ver é "próprios" para o profissional e "equipe" para a recepção.
  app.get('/sem-dono', exigir('consulta.ver'), ok);
  app.get('/lista', exigir('consulta.ver', { lista: true }), ok);
  app.get('/registro/:dono', exigir('consulta.ver', { registro: (req) => (req.params.dono === 'nenhum' ? null : { profissionalId: String(req.params.dono) }) }), ok);
  app.get('/oculto/:dono', exigir('consulta.ver', { ocultar: 'Consulta não encontrada', registro: (req) => ({ profissionalId: String(req.params.dono) }) }), ok);
  app.get('/com-paciente', exigir('consulta.ver', { paciente: true }), ok);
  app.get('/portal', somentePaciente, ok);
  app.get('/remarcar/:dono', exigir('consulta.remarcar', { registro: (req) => ({ profissionalId: String(req.params.dono) }) }), ok);
  app.use(tratarErros);
  servidor = app.listen(0);
  await new Promise((resolve) => servidor.once('listening', resolve));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((resolve) => servidor.close(() => resolve())));

const pedir = async (quem: string, caminho: string) => {
  const resposta = await fetch(`${base}${caminho}`, { headers: { 'x-quem': quem } });
  return { status: resposta.status, dados: await resposta.json() };
};

test('exigir: alcance "equipe" passa sem consultar o dono e informa o alcance', async () => {
  assert.deepEqual(await pedir('recepcao', '/sem-dono'), { status: 200, dados: { alcance: 'equipe' } });
});

test('exigir: "próprios" sem forma de saber o dono é negado por padrão', async () => {
  assert.equal((await pedir('medico', '/sem-dono')).status, 403);
});

test('exigir: em listas, "próprios" passa e o handler filtra pelo alcance', async () => {
  assert.deepEqual(await pedir('medico', '/lista'), { status: 200, dados: { alcance: 'proprios' } });
});

test('exigir: "próprios" confere o dono do registro; inexistente responde 404', async () => {
  assert.equal((await pedir('medico', '/registro/p1')).status, 200);
  assert.equal((await pedir('medico', '/registro/p2')).status, 403);
  assert.equal((await pedir('medico', '/registro/nenhum')).status, 404);
});

test('exigir: com "ocultar", o registro de outro responde 404 com a mensagem da rota', async () => {
  assert.deepEqual(await pedir('medico', '/oculto/p2'), { status: 404, dados: { erro: 'Consulta não encontrada' } });
});

test('paciente: fica fora da matriz; só passa onde a rota aceita o portal', async () => {
  assert.equal((await pedir('paciente', '/sem-dono')).status, 403);
  assert.deepEqual(await pedir('paciente', '/com-paciente'), { status: 200, dados: { alcance: null } });
  assert.equal((await pedir('paciente', '/portal')).status, 200);
  assert.equal((await pedir('recepcao', '/portal')).status, 403);
});

test('permissões individuais: revogar tira a ação da atendente; o resto segue o modelo', async () => {
  assert.equal((await pedir('recepcao', '/remarcar/p1')).status, 200);
  assert.equal((await pedir('atendente', '/remarcar/p1')).status, 403);
  assert.equal((await pedir('atendente', '/sem-dono')).status, 200, 'consulta.ver continua');
});

test('permissões individuais: conceder "próprios" ao profissional vale só para os registros dele', async () => {
  assert.equal((await pedir('medico', '/remarcar/p1')).status, 403, 'pelo modelo, não remarca');
  assert.deepEqual(await pedir('medico2', '/remarcar/p1'), { status: 200, dados: { alcance: 'proprios' } });
  assert.equal((await pedir('medico2', '/remarcar/p2')).status, 403);
});
