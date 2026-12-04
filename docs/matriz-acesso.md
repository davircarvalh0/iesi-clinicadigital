# Matriz de acesso dos funcionários

Define, para cada ação do sistema, se o funcionário pode executá-la e sobre quais registros, em quatro
modelos iniciais: administrador, gerente, recepção e profissional de saúde.

> Os modelos de administrador, recepção e profissional mantêm o que o sistema já fazia. O de gerente é novo
> (perfil de login `gerente`) e precisa do aceite do PO.

Fonte única: [`packages/eventos/src/permissoes.ts`](../packages/eventos/src/permissoes.ts). As rotas dos três serviços
e as telas leem a matriz; a tabela abaixo é conferida contra o código por teste. Para mudar uma regra, mude a matriz
(e esta tabela): rotas e telas acompanham.

## Alcance: sobre quais registros

| Alcance | Registros |
| --- | --- |
| **Equipe** | Todos os registros da clínica, de qualquer profissional ou funcionário. |
| **Próprios** | Só os ligados ao próprio funcionário: as consultas e o cadastro do profissional vinculado à conta, ou a própria conta. |
| — | O funcionário não pode executar a ação. |

Cada ação declara o que liga um registro a um funcionário (`DONO_DOS_REGISTROS`): as ações de consulta e de
profissional olham o profissional do registro; as de conta, a conta. Ações sem dono (pacientes, lembretes,
indicadores, integração) só existem com alcance Equipe.

## Matriz

<!-- matriz:inicio -->
| Ação | Descrição | Administrador | Gerente | Recepção | Profissional |
| --- | --- | --- | --- | --- | --- |
| `consulta.ver` | Ver a agenda e o detalhe das consultas | Equipe | Equipe | Equipe | Próprios |
| `consulta.agendar` | Agendar consultas, inclusive encaixes fora da grade | Equipe | Equipe | Equipe | — |
| `consulta.remarcar` | Remarcar consultas | Equipe | Equipe | Equipe | — |
| `consulta.cancelar` | Cancelar consultas | Equipe | Equipe | Equipe | — |
| `consulta.confirmar` | Confirmar a presença do paciente | Equipe | Equipe | Equipe | — |
| `consulta.registrarChegada` | Registrar ou desfazer a chegada do paciente | Equipe | Equipe | Equipe | — |
| `consulta.registrarAtendimento` | Registrar a situação final da consulta (concluída ou falta) | Equipe | Equipe | Equipe | Próprios |
| `agenda.verHorarios` | Ver os horários livres dos profissionais | Equipe | Equipe | Equipe | — |
| `filaEspera.gerenciar` | Consultar e gerenciar os pedidos da fila de espera | Equipe | Equipe | Equipe | — |
| `paciente.ver` | Ver o cadastro dos pacientes e suas autorizações de contato | Equipe | Equipe | Equipe | — |
| `paciente.editarContato` | Corrigir nome e contato do paciente | Equipe | Equipe | Equipe | — |
| `paciente.registrarAutorizacao` | Registrar autorização ou revogação de contato | Equipe | Equipe | Equipe | — |
| `paciente.abrirContaPortal` | Abrir a conta do paciente no portal | Equipe | Equipe | Equipe | — |
| `lembrete.ver` | Ver lembretes, trilha de envio, atividades e modo de envio | Equipe | Equipe | Equipe | — |
| `lembrete.resolver` | Resolver envio de lembrete com resultado incerto | Equipe | Equipe | Equipe | — |
| `profissional.ver` | Ver o cadastro e a disponibilidade dos profissionais | Equipe | Equipe | Equipe | Próprios |
| `profissional.gerenciar` | Cadastrar, editar, ativar e desativar profissionais | Equipe | Equipe | — | — |
| `profissional.definirDisponibilidade` | Definir a disponibilidade semanal dos profissionais | Equipe | Equipe | — | — |
| `indicadores.ver` | Ver os indicadores da clínica | Equipe | Equipe | — | — |
| `funcionario.gerenciar` | Criar, editar, ativar e desativar contas de funcionários e mudar seu acesso | Equipe | — | — | — |
| `funcionario.ajustarPermissoes` | Conceder, revogar ou restaurar permissões individuais de funcionários | Equipe | Equipe | — | — |
| `integracao.verEventos` | Ver os eventos publicados pela agenda | Equipe | Equipe | Equipe | — |
| `integracao.reprocessarErros` | Inspecionar e reprocessar a fila de erros da integração | Equipe | — | — | — |
| `conta.gerenciarPropria` | Ver e editar os próprios dados, trocar a senha e sair | Próprios | Próprios | Próprios | Próprios |
<!-- matriz:fim -->

Exemplo da regra: o profissional registra a conclusão ou a falta **só das próprias consultas**
(`consulta.registrarAtendimento`: Próprios), enquanto a recepção remarca **consultas de toda a equipe**
(`consulta.remarcar`: Equipe).

## Perfis de login e modelos

| Perfil de login | Modelo |
| --- | --- |
| `administrador` | Administrador |
| `gerente` | Gerente |
| `recepcionista` | Recepção |
| `profissional` | Profissional de saúde (a conta exige o vínculo `profissionalId`) |
| `paciente` | Nenhum: fica fora da matriz (veja abaixo) |

O administrador cria contas de gerente em **Equipe e acessos**, como as demais. Mudar o perfil de uma conta encerra
as sessões dela, porque o token carrega o perfil.

## Os modelos

- **Administrador**: tudo. É o único que mexe nas contas e no acesso dos funcionários e na operação técnica da integração (fila de erros).
- **Gerente** (novo): gestão da clínica. Faz tudo o que a recepção faz e também cuida dos profissionais, da disponibilidade e dos indicadores.
  Não mexe no acesso dos funcionários nem na operação técnica.
- **Recepção**: atendimento de toda a equipe: agenda, pacientes, contas do portal e lembretes. Não altera profissionais nem vê indicadores.
- **Profissional de saúde**: só a própria agenda. Vê as próprias consultas e o próprio cadastro e registra conclusão ou falta.
  Não confirma presença: a confirmação é da recepção ou do paciente (US-28).

Os modelos são cumulativos: profissional ⊂ recepção ⊂ gerente ⊂ administrador, em ações.

## Como as rotas e as telas leem a matriz

- **Serviços.** Cada rota declara a ação que exige: `exigir('consulta.remarcar', …)` no Agendamento e na Notificação,
  `exigirAcao(…)` no Cadastro. O perfil da sessão vira um modelo (`modeloDoPerfil`), e a matriz diz o alcance.
  - **Equipe:** passa.
  - **Próprios:** a rota precisa dizer de quem é o registro (a consulta do `:id`, o profissional do `:id`, a própria
    conta) e só passa se for do funcionário. Rota que não sabe dizer o dono **nega**: nada é liberado por esquecimento.
    Em listas, o handler filtra: o profissional recebe só as próprias consultas e só o próprio cadastro.
  - Consulta de outro profissional responde `404` (não revela que existe); o cadastro de outro profissional, `403`.
- **Telas.** O login devolve `usuario.permissoes` (a linha da matriz do modelo, com os ajustes individuais da conta).
  Menu, rotas do navegador e botões perguntam `pode(usuario, ação)` ([`app/permissoes.ts`](../apps/recepcao/src/app/permissoes.ts)).
  Em "Equipe e acessos", o gerente vê os profissionais e as permissões da equipe, sem criar nem editar contas.
  Quem decide de verdade são os serviços.

## Onde cada ação é aplicada

| Ação | Rotas |
| --- | --- |
| `consulta.ver` | Agendamento `GET /consultas` (próprios: só as do profissional), `GET /consultas/:id` (de outro profissional, `404`) |
| `consulta.agendar` | Agendamento `POST /consultas` (próprios: só para o profissional vinculado) |
| `consulta.remarcar` | Agendamento `PATCH /consultas/:id` |
| `consulta.cancelar` | Agendamento `DELETE /consultas/:id` |
| `consulta.confirmar` | Agendamento `PATCH /consultas/:id/status` com `confirmada` |
| `consulta.registrarAtendimento` | Agendamento `PATCH /consultas/:id/status` com `concluida` ou `falta` |
| `agenda.verHorarios` | Agendamento `GET /consultas/horarios-disponiveis` |
| `paciente.ver` | Cadastro `GET /pacientes`, `POST /pacientes/busca-cpf`, `GET /pacientes/:id`, `GET /pacientes/:id/autorizacoes`; Notificação `GET /autorizacoes/:idPaciente` |
| `paciente.editarContato` | Cadastro `PATCH /pacientes/:id` |
| `paciente.registrarAutorizacao` | Cadastro `POST /pacientes/:id/autorizacoes` |
| `paciente.abrirContaPortal` | Cadastro `POST /usuarios` com perfil `paciente` |
| `lembrete.ver` | Notificação `GET /lembretes`, `/lembretes/painel`, `/lembretes/:idConsulta/trilha`, `/atividades`, `/envio/configuracao` |
| `lembrete.resolver` | Notificação `POST /lembretes/:idConsulta/resolucao` e `POST /lembretes/:idConsulta/reenviar` |
| `profissional.ver` | Agendamento `GET /profissionais` (próprios: só o próprio cadastro), `GET /profissionais/:id`, `GET /profissionais/:id/disponibilidade` |
| `profissional.gerenciar` | Agendamento `POST /profissionais`, `PATCH /profissionais/:id`, `PATCH /profissionais/:id/status` |
| `profissional.definirDisponibilidade` | Agendamento `PUT /profissionais/:id/disponibilidade` |
| `indicadores.ver` | Agendamento `GET /indicadores/resumo`, `GET /indicadores/consultas` |
| `funcionario.gerenciar` | Cadastro `POST /usuarios` com perfil de funcionário, `GET /usuarios`, `GET`/`PATCH /usuarios/:id`, `PATCH /usuarios/:id/status`, `PUT /usuarios/permissoes/delegaveis`, `GET /usuarios/auditoria/acesso` |
| `funcionario.ajustarPermissoes` | Cadastro `PUT`/`DELETE /usuarios/:id/permissoes/:acao`; para ver, também `GET /usuarios`, `GET /usuarios/:id/permissoes`, `GET /usuarios/:id/auditoria`, `GET /usuarios/permissoes/delegaveis` (qualquer uma das duas ações de funcionário) |
| `integracao.verEventos` | Agendamento `GET /eventos` |
| `integracao.reprocessarErros` | Notificação `/operacao/*` |
| `conta.gerenciarPropria` | Cadastro `POST /usuarios/logout`, `PATCH /usuarios/minha-conta`, `PATCH /usuarios/minha-conta/senha` |

## Permissões individuais

O modelo do perfil é o ponto de partida. Cada conta de funcionário pode ter **ajustes** sobre ele, ação por ação.
Por exemplo, "só atendentes autorizados remarcam": a recepção remarca pelo modelo, e o remarcar é revogado nas
atendentes que não estão autorizadas.

- **Ajustes.** Um ajuste concede com um alcance (`equipe` ou `proprios`) ou revoga (`negado`). Restaurar o padrão
  apaga o ajuste. Pedir o mesmo que o modelo dá também restaura: só se guarda o que muda algo.
- **De onde vem cada permissão.** Em "Equipe e acessos" › Permissões, cada ação mostra o padrão do modelo, o que vale
  agora e a origem:
  - **Do modelo:** sem ajuste.
  - **Concedida:** o modelo não dá a ação.
  - **Revogada:** o modelo dá a ação, e ela foi tirada.
  - **Ajustada:** o alcance mudou.
- **Quem ajusta.** É a ação `funcionario.ajustarPermissoes`, do administrador e do gerente.
  - O administrador ajusta qualquer conta de funcionário, exceto contas de administrador.
  - O gerente ajusta só contas de recepção e de profissional. Ele não ajusta outros gerentes nem a própria conta,
    e mexe só nas ações que o administrador liberou para delegar, até o alcance que ele mesmo tem.
  - O administrador escolhe as ações delegáveis na mesma tela (`PUT /usuarios/permissoes/delegaveis`). A lista começa
    com as ações sobre consultas: agendar, remarcar, cancelar, confirmar e registrar atendimento.
- **O que nunca se ajusta.** `funcionario.gerenciar`, `funcionario.ajustarPermissoes` e `conta.gerenciarPropria` são fixos
  do perfil. "Próprios" só vale em ações cujo registro tem dono (consultas, profissional). Em `paciente.ver`, por
  exemplo, só cabe equipe ou nada.
  Uma linha inválida que esteja no banco é ignorada: nunca dá acesso. Mudar o perfil da conta restaura o padrão,
  porque os ajustes eram relativos ao modelo antigo.
- **Vale na sessão aberta.** Os ajustes **não vão no token**.
  - O Cadastro os lê do banco a cada pedido.
  - O Agendamento e a Notificação os recebem de `GET /usuarios/sessao`, que já consultam a cada pedido para validar
    a sessão.
  - Uma revogação vale no pedido seguinte, sem novo login: a ação passa a responder `403`, e o resto da sessão continua.
  - A tela relê `GET /usuarios/minha-conta/permissoes` ao voltar o foco, a cada minuto e logo depois de um `403`.
    Assim, o botão some sem sair do sistema.
- **Trilha.** Toda mudança de acesso fica em `auditoria_acesso`, na mesma transação da mudança, com autor, quando,
  conta, ação, antes e depois. Isso vale para conceder, revogar, ajustar e restaurar, para a lista de delegáveis e
  para criar conta, mudar perfil ou vínculo, ativar e desativar.
  - Cada conta mostra o próprio histórico (`GET /usuarios/:id/auditoria`).
  - O administrador vê as últimas mudanças da clínica (`GET /usuarios/auditoria/acesso`).
- **Migração das contas atuais.** A migração `20261203130000_permissoes_individuais` cria as tabelas e não cria nenhum
  ajuste. Assim, cada funcionário continua com exatamente o acesso que tinha, que é o do modelo do perfil. Ela também
  registra na trilha uma linha `conta_migrada` por funcionário, com o modelo atribuído. O paciente fica fora.

## O paciente fica fora da matriz

O paciente não é funcionário: não tem modelo nem `permissoes`. As rotas do portal (US-27) aceitam só o perfil
`paciente` (`somentePaciente`) ou o aceitam ao lado de uma ação da equipe (`exigir(…, { paciente: true })`), com as
regras do portal no próprio handler: só as próprias consultas, sem vínculo pendente, profissionais ativos, a própria
conta. Em qualquer outra rota de funcionário, o paciente recebe `403`. Misturá-lo na matriz criaria um "alcance" que
não é de funcionário e enfraqueceria as regras do portal, que são fixas.

Também ficam fora: o login e a recuperação de senha (antes de haver alguém identificado), `GET /usuarios/sessao`
(validação da sessão que os outros serviços usam para qualquer perfil), o webhook do WhatsApp (assinado pela Meta) e
os controles `/demo` (só no ambiente de testes, administrador).

## Decisões e limites

- **O modelo de gerente é uma proposta** (gestão da clínica sem acesso às contas nem à operação técnica) e precisa do aceite do PO.
- **Divergência resolvida:** com alcance Próprios em `profissional.ver`, o profissional agora lista só o próprio
  cadastro em `GET /profissionais` (antes a lista era negada).
- **Equipe é a clínica inteira.** O protótipo atende uma clínica e não tem unidades nem equipes menores.
  Se surgirem, entra um alcance intermediário sem mudar as ações.
- **Mudar o perfil encerra as sessões; ajustar uma permissão, não.** Os ajustes individuais valem no pedido seguinte
  da sessão aberta, e as telas os releem sozinhas. Mudar a matriz no código (os modelos) exige nova versão dos
  serviços. Quem estava logado recebe as permissões novas na tela na próxima releitura.
- **A delegação inicial ao gerente** (ações sobre consultas) é uma proposta. O administrador a muda na tela.

## Evidências

- Unidade da matriz: `packages/eventos/test/permissoes.test.mjs` (regras, hierarquia dos modelos, alcance sobre
  registros, perfis de login e esta tabela comparada ao código); `acesso.test.mjs` (token do gerente).
- Autorização: `services/agendamento/test/acesso.test.ts` (alcance, "próprios" negado por padrão, 404 ao ocultar, paciente).
- Conformidade, sem banco (`npm test` de cada serviço), rota a rota e para cada perfil, inclusive o gerente:
  `services/agendamento/test/matriz-acesso.test.ts` (consulta e profissional do próprio e de outro, filtro das listas),
  `services/notificacao/test/matriz-acesso.test.ts` e `services/cadastro/test/matriz-acesso.test.ts` (própria conta e de
  outro; paciente só na própria conta).
- Permissões individuais, sem banco: `permissoes.test.mjs` (exceções válidas e inválidas, limites da delegação),
  `acesso.test.mjs` (exceções fora do token, vindas da sessão central), `agendamento/test/acesso.test.ts` (revogado e
  concedido "próprios") e `cadastro/test/matriz-acesso.test.ts` (revogação vale no mesmo token; linha inválida não dá acesso).
- Telas: `apps/recepcao/teste/permissoes.test.ts` (mesmas ações dos serviços; telas e primeira tela de cada perfil;
  permissões efetivas) e `acessos.test.ts` (origem e texto da trilha).
- Aceite com sessão real: `scripts/permissoes-individuais.integracao.test.mjs`. O gerente concede o remarcar a uma
  atendente, revoga, e a API bloqueia na sessão que já estava aberta. A suíte também cobre "próprios" no profissional,
  os limites do gerente, a lista de delegáveis, a trilha e a restauração ao mudar o perfil.
- Migração: `npm run test:migracao-permissoes` aplica as migrações reais num banco temporário que já tem contas de cada
  perfil e confere que o acesso fica equivalente e que a trilha tem uma linha por funcionário.
- Integração com sessão real: `npm run test:matriz` (gerente criado, login com permissões, liberado e negado nos três
  serviços, sessão encerrada ao mudar o perfil) e `test:us26` (lista do profissional).
