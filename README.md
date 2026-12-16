# Petshop · Agenda de banho e tosa

Uma agenda local em Node.js e SQLite para explorar um problema de concorrência. Quando dois atendentes tentam reservar o mesmo profissional no mesmo horário, só uma solicitação pode ser aceita.

## Testar em um minuto

Use Node.js 24 ou superior. O projeto usa apenas a biblioteca padrão. Execute na raiz do repositório.

```sh
node --test agenda.test.mjs
node agenda.mjs reservar pedido-01 ana Lua 2027-02-01T12:00Z 60
node agenda.mjs listar
node agenda.mjs cancelar pedido-01
```

O horário usa UTC e a duração é expressa em minutos. O primeiro comando de reserva cria `agenda.sqlite` na pasta atual. Use identificadores fictícios ao compartilhar exemplos.

## Experimento de concorrência

Em dois terminais na mesma pasta, execute os comandos abaixo com o mesmo horário disponível.

```sh
node agenda.mjs reservar pedido-02 bia Sol 2027-02-01T15:00Z 30
node agenda.mjs reservar pedido-03 bia Max 2027-02-01T15:15Z 30
```

Uma operação termina com “Horário ocupado”. O teste automatizado executa as duas reservas em processos independentes com um banco temporário e verifica o estado persistido.

## Decisões de projeto

- **Intervalos semiabertos** permitem que o próximo atendimento comece exatamente no fim do anterior.
- **Transação imediata** reserva a escrita antes da leitura de disponibilidade. O SQLite serializa as escritas no arquivo, inclusive entre profissionais diferentes. O tempo máximo de espera pelo bloqueio é de cinco segundos.
- **Idempotência** permite repetir uma solicitação com o mesmo identificador e os mesmos parâmetros. Reutilizar a chave com parâmetros diferentes gera erro. Cancelamentos preservam o registro, por isso uma nova reserva precisa de outra chave.
- **Índice parcial** restringe a busca de conflitos aos horários ativos.

A interface é de linha de comando e o armazenamento é local. A aplicação pressupõe operadores com acesso confiável ao arquivo. A suíte cobre conflitos, limites de intervalos, cancelamentos, reenvios e datas inválidas.
