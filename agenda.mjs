import { DatabaseSync } from 'node:sqlite';

export function openAgenda(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS bookings (
      request_id TEXT PRIMARY KEY NOT NULL,
      professional TEXT NOT NULL,
      pet TEXT NOT NULL,
      starts_at INTEGER NOT NULL,
      ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
      cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0,1))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS busy_times
      ON bookings (professional, starts_at, ends_at) WHERE cancelled = 0;
  `);

  const find = db.prepare('SELECT * FROM bookings WHERE request_id = ?');
  const conflict = db.prepare(`
    SELECT 1 FROM bookings
    WHERE cancelled = 0 AND professional = ? AND starts_at < ? AND ends_at > ?
    LIMIT 1
  `);
  const insert = db.prepare(`
    INSERT INTO bookings (request_id, professional, pet, starts_at, ends_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  function reserve(id, professional, pet, start, minutes) {
    for (const value of [id, professional, pet]) {
      if (typeof value !== 'string' || !value.trim()) throw Error('Identificação obrigatória.');
    }
    const startsAt = Date.parse(start);
    if (!Number.isFinite(startsAt) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(start)
        || new Date(startsAt).toISOString().slice(0, 16) + 'Z' !== start) {
      throw Error('Use uma data UTC válida no formato AAAA-MM-DDTHH:mmZ.');
    }
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      throw Error('Duração inválida. Informe de 1 a 1440 minutos.');
    }
    const endsAt = startsAt + minutes * 60_000;
    const staff = professional.trim().toLowerCase();
    const name = pet.trim();

    // Reserve the write lock before checking availability across processes.
    db.exec('BEGIN IMMEDIATE');
    try {
      const previous = find.get(id);
      if (previous) {
        if (previous.professional !== staff || previous.pet !== name ||
            previous.starts_at !== startsAt || previous.ends_at !== endsAt) {
          throw Error('Identificador já usado para outra operação.');
        }
      } else {
        if (conflict.get(staff, endsAt, startsAt)) throw Error('Horário ocupado.');
        insert.run(id, staff, name, startsAt, endsAt);
      }
      const booking = previous ?? find.get(id);
      db.exec('COMMIT');
      return booking;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    reserve,
    cancel(id) {
      const result = db.prepare('UPDATE bookings SET cancelled = 1 WHERE request_id = ?').run(id);
      if (!result.changes) throw Error('Reserva inexistente.');
    },
    list() {
      return db.prepare('SELECT * FROM bookings WHERE cancelled = 0 ORDER BY starts_at, request_id').all();
    },
    close() { db.close(); },
  };
}

if (import.meta.main) {
  const [command, id, professional, pet, start, minutes] = process.argv.slice(2);
  const agenda = openAgenda('agenda.sqlite');
  try {
    if (command === 'reservar') {
      console.log(agenda.reserve(id, professional, pet, start, Number(minutes)));
    } else if (command === 'cancelar' && id) {
      agenda.cancel(id);
    } else if (command === 'listar') {
      console.table(agenda.list().map(({ request_id, professional, pet, starts_at, ends_at }) => ({
        id: request_id, profissional: professional, pet,
        inicio: new Date(starts_at).toISOString(), fim: new Date(ends_at).toISOString(),
      })));
    } else {
      throw Error('Use reservar <id> <profissional> <pet> <início UTC> <minutos>, cancelar <id> ou listar.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    agenda.close();
  }
}
