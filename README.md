# Clínica Digital · Vida & Saúde

Protótipo acadêmico (IESI · CIn/UFPE): plataforma orientada a eventos para clínicas de pequeno porte.

Documentação: [docs/README.md](docs/README.md) (arquitetura, contratos, operação, rastreabilidade).
Verificação completa em um comando: `npm run verificar` ([docs/US-20.md](docs/US-20.md)).

## Como rodar

O login é obrigatório. Antes da primeira subida, gere as credenciais locais com `npm run preparar:acesso`.
Consulte `ADMIN_EMAIL` e `ADMIN_SENHA` no arquivo `.env` (não versionado). O Cadastro cria o primeiro administrador
somente quando ainda não há usuários. A chave `AUTH_SECRET` deve permanecer igual nos três serviços e ter pelo menos 32 bytes.
O administrador cadastra profissionais e cria contas de recepção, profissionais ou outros administradores na tela Administração.
Os profissionais visualizam apenas sua própria agenda. Endpoints de operação são exclusivos de administrador.
Os controles de demonstração não aparecem na interface e só são habilitados, com autenticação administrativa, pelos testes isolados.

```bash
npm run preparar:acesso      # preserva configurações existentes e gera credenciais faltantes
docker compose up --build --wait   # termina quando os serviços migraram e responderam
```

O projeto aparece como `iesi-clinicadigital` no Docker Desktop. Use o comando acima sem `-p` para a execução padrão da equipe. Nomes alternativos são úteis para ambientes isolados de teste.

| O quê | Onde |
| --- | --- |
| Tela da recepção | http://localhost:8080 |
| Agendamento (API) | http://localhost:3001 |
| Notificação (API) | http://localhost:3002 |
| Cadastro único (API) | http://localhost:3003 |
| Painel do RabbitMQ | http://localhost:15672 (clinica / clinica) |

### Seed automático

Com `SEED_DEMO=true` no `.env` (o `preparar:acesso` já liga), o `docker compose up` roda o serviço `seed`
(`scripts/seed.mjs`) depois que tudo está saudável, e o `--wait` só termina com a carga pronta. Pela API, ele cria
4 profissionais com grade semanal, cerca de 40 consultas nas próximas duas semanas (confirmadas, canceladas, remarcada
e check-in das de hoje), 10 pacientes com contato e autorização de WhatsApp (1 fica sem, de propósito), 2 pedidos na
fila de espera e as contas abaixo, todas com a senha `SEED_SENHA` do `.env`:

| Conta | Perfil |
| --- | --- |
| `recepcao@clinica.local` | recepcionista |
| `ana@`, `paulo@`, `carla@`, `rafael@clinica.local` | profissional (vê só a própria agenda) |
| `maria@clinica.local` | paciente (portal) |

É idempotente: subir de novo não duplica nada. Para rodar à mão: `npm run seed`. Para recomeçar do zero: `docker compose down -v`.

Para popular a agenda com consultas **fictícias** (passa pela API, então gera eventos, pacientes e lembretes reais):

```bash
npm run demo:popular
```

CPFs são inválidos por construção (`000.000.xxx`), telefones ficam na faixa não atribuída `81 9 0000-0xxx` e os nomes têm o
sobrenome "Exemplo". O roteiro confere a propagação nos três serviços e mostra só contagens. Rodar de novo não duplica dados.

### Ambiente limpo e reproduzível (US-19)

```bash
npm run ambiente:limpo            # projeto Compose isolado, portas próprias, .env.example; remove tudo ao final
npm run ambiente:limpo -- --manter    # deixa no ar em http://localhost:18080
```

O roteiro sobe do zero, confere migrações e saúde, carrega os dados fictícios, sobe uma segunda vez sem apagar volumes e
grava comandos, versões e resultado em `docs/evidencias/us19-ambiente-limpo.txt`. As portas do Compose são configuráveis
(`RECEPCAO_PORTA`, `AGENDAMENTO_PORTA` etc., veja `.env.example`). Detalhes em [docs/US-19.md](docs/US-19.md).

### Roteiro histórico de testes (ambiente isolado)

As ações de simulação abaixo não estão disponíveis na interface de uso normal. Os testes isolados habilitam
controles de falha com `TEST_CONTROLS=true`, sempre exigindo acesso administrativo.

- **Caminho feliz:** "Nova consulta" → o feed mostra *Evento publicado* (Agendamento) e *Lembrete programado* (Notificação). No horário, aparece *Envio simulado* no canal log ou *Aceito pelo WhatsApp* quando o provedor retorna um identificador.
- **Cancelar / Remarcar:** o selo do lembrete muda sozinho para *cancelado* ou é reprogramado.
- **Notificação fora do ar:** desligue o interruptor do "Modo demonstração", faça alterações (o contador de eventos na fila sobe) e religue: a fila é processada. Também funciona com `docker compose stop notificacao`.
- **Falhas e sincronização (US-18):** a faixa abaixo do título mostra cada serviço com o horário da última atualização. Com o consumo pausado, cancele ou remarque: a consulta mostra *Sincronização pendente* até a Notificação processar. Com a Notificação parada, os lembretes aparecem como *situação desconhecida*. Detalhes em [docs/US-18.md](docs/US-18.md).
- **Evento duplicado:** "Reenviar último evento" publica de novo o mesmo `id_evento`; o feed mostra *Evento duplicado ignorado*.

### Desenvolvimento local (sem containers para os serviços)

```bash
npm install                 # também compila @clinica/eventos e gera os clients do Prisma
npm run infra               # sobe RabbitMQ e os três Postgres
cp services/agendamento/.env.example services/agendamento/.env
cp services/notificacao/.env.example services/notificacao/.env
cp services/cadastro/.env.example services/cadastro/.env
npm run prisma:deploy -w @clinica/agendamento && npm run prisma:deploy -w @clinica/notificacao
npm run dev:agendamento     # em terminais separados
npm run dev:notificacao
npm run prisma:deploy -w @clinica/cadastro
npm run dev:cadastro
npm run dev:recepcao        # http://localhost:5173
```

Ao mudar um `schema.prisma`: `npm run prisma:migrate -w @clinica/<servico>`.
Ao mudar o pacote de eventos: `npm run build -w @clinica/eventos`.

## Estrutura

```
packages/eventos        contrato compartilhado: envelope, tipos dos eventos e nomes do barramento
services/agendamento    consultas + outbox + publicador (Postgres próprio, porta 3001)
services/notificacao    consumidor idempotente + lembretes + rotina de envio + canais (Postgres próprio, porta 3002)
services/cadastro       paciente mestre por CPF + busca/edição + outbox (Postgres próprio, porta 3003)
  src/canais            adaptadores de terceiros: CanalEnvio, CanalWhatsApp, CanalLog
apps/recepcao           tela React (Vite); chama /api/agendamento, /api/notificacao e /api/cadastro
infra/rabbitmq          topologia declarada (exchange clinica.eventos, fila notificacao.consultas, fila de erros)
```

### Fluxo

```
Recepção ──HTTP──▶ Agendamento ──(transação)──▶ consultas + outbox
                                   publicador ──▶ clinica.eventos (topic)
                                                    │ consulta.*
                                                    ▼
                                    notificacao.consultas ──(falhas repetidas)──▶ notificacao.consultas.erros
                                                    │
                                     Notificação: eventos_processados + lembretes
                                       rotina de envio ──▶ CanalEnvio (WhatsApp | log)
Recepção ──HTTP (polling)──▶ Notificação GET /lembretes
```

Regras: serviços não se chamam diretamente, cada um tem seu banco, terceiros entram por adaptadores
e eventos não carregam conteúdo clínico.

## Pacientes reais (US-07)

Clique em **Pacientes** para buscar por nome (sem distinguir maiúsculas/minúsculas) ou CPF, com ou sem máscara.
**Editar contatos** altera telefone e e-mail no Cadastro único e exibe o retorno do servidor.
O total é contado no cadastro mestre, independentemente de consultas, filtros e paginação.
Agendamentos criam/vinculam pacientes por CPF via RabbitMQ; novas consultas não sobrescrevem contatos já corrigidos.
Alterações publicam `paciente.atualizado` v1 e atualizam a cópia de contato dos lembretes pendentes.

```bash
npm run typecheck
npm run build
npm test
# Com Compose ativo e CANAL_ENVIO=log, em ambiente local de demonstração:
npm run test:integracao
```

Os testes de integração criam somente dados fictícios e os mantêm para inspeção. Para outra porta do gateway,
defina `TEST_BASE_URL` (por exemplo, `http://localhost:18080`). Os contratos REST, eventos, evidências e limites
estão em [docs/US-07.md](docs/US-07.md).

## Reutilizar paciente no agendamento (US-08)

Em **Nova consulta**, digite o CPF completo e clique em **Buscar CPF**. Se o Cadastro encontrar o
paciente, o formulário preenche nome e telefone e usa o ID mestre. Para CPF novo, informe os
dados manualmente. Se o Cadastro estiver indisponível, é possível tentar novamente ou continuar
com dados manuais. A agenda mostra o vínculo pendente até receber a confirmação por evento.

O contrato e o roteiro de validação em um Compose isolado estão em [docs/US-08.md](docs/US-08.md).

## Lembretes da recepção (US-10 e US-12)

O modo normal programa lembretes 24 horas antes da consulta, com exibição em `America/Recife`.
Para uma demonstração, configure `LEMBRETE_ANTECEDENCIA_MINUTOS=1` e `CANAL_ENVIO=log`.
Quando a antecedência já passou, uma consulta futura pode receber o lembrete no próximo ciclo.
Consultas iniciadas têm o lembrete descartado com o motivo registrado.

Consulte a [política de antecedência](docs/US-10.md) e o [contrato dos resultados de envio](docs/US-12.md).

## Evitar envio obsoleto após cancelamento ou remarcação (US-11)

Cancelar uma consulta antes do envio garante que o lembrete nunca chegue a ser enviado. Eventos
fora de ordem (reentregas atrasadas) não reativam um cancelamento nem desfazem uma remarcação mais
recente. Um envio já em andamento quando chega um cancelamento conclui normalmente — o resultado
real nunca é ocultado como cancelamento bem-sucedido.

As regras de sequência, a reserva de envio e os limites conhecidos estão em [docs/US-11.md](docs/US-11.md).

## Autorização de contato (US-14)

Em **Pacientes → Editar cadastro**, registre por canal (WhatsApp, SMS, e-mail) a autorização ou a revogação
informada pelo paciente, com a origem (presencial, telefone, formulário). **Sem registro não há envio**: a Notificação
confere sua cópia da autorização antes de cada tentativa de envio e marca *Lembrete bloqueado* quando ela é desconhecida ou
revogada. O modal mostra se a cópia da Notificação já recebeu a última versão. `npm run demo:popular` autoriza o WhatsApp
de todos os pacientes fictícios menos um, cujo lembrete aparece bloqueado. Detalhes em [docs/US-14.md](docs/US-14.md).

## Lista de lembretes (US-09)

Na barra lateral, **Lembretes** abre uma tela própria com os lembretes de hoje, dos próximos ou dos últimos 7 dias, ou de
todo o período. Dá para filtrar por uma ou mais situações e ver quantos lembretes há em cada uma. Cada item mostra a
consulta, a previsão ou a conclusão do envio, o modo (real ou simulado), as tentativas e o motivo, sem CPF nem telefone.
A API é `GET /api/notificacao/lembretes/painel`; detalhes em [docs/US-09.md](docs/US-09.md).

## Trilha e envio sem confirmação (US-13 e US-15)

Em **Lembretes**, **Ver trilha** mostra a linha do tempo de cada lembrete: programação, remarcação, bloqueio e cada
chamada ao canal com o desfecho ([docs/US-13.md](docs/US-13.md)). O topo da tela informa se o envio é **real** ou
**simulado** e por quê. No modo real, só os telefones de `WHATSAPP_DESTINOS_PERMITIDOS` recebem mensagem. Se o WhatsApp
não responder depois do pedido, o lembrete fica **sem confirmação**. Ele não é repetido sozinho: a recepção decide na
trilha entre reenviar ou manter sem reenvio, e a decisão fica registrada ([docs/US-15.md](docs/US-15.md)).

## Agenda da clínica (US-31)

Em **Agenda**, alterne entre **Dia**, **Semana** e **Turno** e filtre por especialidade, profissional e situação (o filtro fica
na URL). A grade **Horários** mostra, a partir da disponibilidade de cada profissional, os horários livres, ocupados e
bloqueados; clicar num horário livre abre *Nova consulta* já preenchida. A visão do turno destaca a próxima consulta,
pacientes na recepção, confirmações pendentes, atrasados, cancelamentos e faltas, com as ações na própria lista.
No dia da consulta, **Chegou** registra o check-in. Em **Fila de espera**, a recepção guarda quem quer um horário; ao clicar num
horário livre, a nova consulta mostra quem aceita aquele profissional e dia, e o pedido sai da fila ao agendar. Detalhes e
contratos em [docs/US-31.md](docs/US-31.md).

## Defesa (US-24)

`npm run demo:ensaio` confere, no ambiente no ar, os cinco resultados demonstráveis do Product Goal: vínculo mestre e
programação, propagação de remarcação e cancelamento, duplicação sem efeito, recuperação após indisponibilidade e modo
de envio explícito. O roteiro proposto, o plano B e os limites a declarar estão em [docs/US-24.md](docs/US-24.md).
