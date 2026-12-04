# Recepção (front-end)

Tela da Clínica Digital: React 19 + TypeScript + Vite, com React Router e TanStack Query.
Conversa só com o gateway em `/api/<serviço>/…` (nginx no Docker, proxy do Vite em desenvolvimento).

```bash
npm run dev:recepcao                       # na raiz; http://localhost:5173 com os serviços nas portas 3001-3003
npm run typecheck -w @clinica/recepcao
npm test -w @clinica/recepcao              # regras de domínio (teste/)
```

## Telas por perfil

Cada tela, menu e botão segue a [matriz de acesso](../../docs/matriz-acesso.md): o login devolve as permissões da
conta (o modelo do perfil com os ajustes individuais), e o front pergunta `pode(usuario, ação)` (`src/app/permissoes.ts`).
A sessão relê as permissões ao voltar o foco, a cada minuto e depois de um `403`: um ajuste vale sem novo login.

| Rota | Perfil | O que faz | Histórias |
| --- | --- | --- | --- |
| `/entrar` | todos | Login; a sessão dura o tempo do token (30 min) | acesso |
| `/agenda` | recepção, gerência, administração | Semana e dia escolhido; nova consulta com busca por CPF; remarcar; cancelar com confirmação; situação do lembrete e sincronização pendente | BL-07, US-08, US-12, US-18 |
| `/pacientes` | recepção, gerência, administração | Busca por nome ou CPF, paginada; cada pessoa aparece uma vez | US-07 |
| `/pacientes/:id` | recepção, gerência, administração | Dados e contato (com controle de revisão), autorizações por canal e histórico, consultas do paciente | US-02, US-14 |
| `/lembretes` | recepção, gerência, administração | Modo de envio explícito, filtros por período e situação, trilha de cada lembrete e decisão sobre envio sem confirmação | US-09, US-12, US-13, US-15 |
| `/minha-agenda` | profissional | Consultas do próprio profissional, só leitura | acesso |
| `/administracao/equipe` | gerência, administração | Profissionais e horários; permissões individuais da equipe, com a origem de cada uma e o histórico. A administração também cria contas, escolhe o que o gerente pode delegar e vê as mudanças de acesso | acesso, matriz |
| `/administracao/operacao` | administração | Saúde dos serviços, fila de erros e reprocessamento | US-06 |

O botão **Integração ao vivo** (barra do topo) abre o painel com os eventos publicados pelo Agendamento e o que a
Notificação fez com eles. Para o administrador, o painel também traz os controles de demonstração (pausar a
Notificação e reenviar o último evento), que só existem com `TEST_CONTROLS=true`.

## Organização

```
src/
  app/          rotas por perfil, sessão, leitura periódica com frescor
  api/          cliente HTTP, contratos (tipos.ts) e chamadas por serviço
  dominio/      regras sem React: datas em America/Recife, CPF e telefone, frescor, lembretes, eventos
  layout/       estrutura (menu, barra de serviços) e painel Integração ao vivo
  telas/        uma pasta por tela
  ui/           componentes compartilhados (selo, aviso, diálogo, campo)
  estilos/      base (tokens), componentes e telas
teste/          testes das regras de domínio (node:test)
```

## Regras que a tela garante

- **Dado sem resposta não vira zero nem "ok".** Cada leitura tem um frescor: carregando, atual, atrasado,
  desatualizado (o serviço caiu e o dado é da última leitura) ou indisponível (situação desconhecida).
- **Falha incerta não é apresentada como feita nem como não feita.** Sem resposta do serviço (rede, prazo, 502-504),
  a tela pede para conferir antes de repetir; no cancelamento, confere sozinha com a próxima leitura da agenda.
- **Simulação nunca parece envio real.** O modo de envio fica no topo de Lembretes e em cada trilha.
- **CPF protegido** na apresentação (só os dígitos do meio) e nenhum CPF ou telefone no painel de eventos.
