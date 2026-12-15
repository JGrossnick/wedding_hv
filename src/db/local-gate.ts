/**
 * Nur für LOKALE SQLite-Dateien (`file:`): Schreibzugriffe eines Prozesses nacheinander.
 *
 * Problem (gefunden im Stresstest, docs/TESTBERICHT.md): `@libsql/client` öffnet für jede
 * Transaktion eine eigene Verbindung zur Datei. Laufen zwei Requests gleichzeitig (z. B. zwei
 * Haushalte speichern ihre Zusage), bekommt die zweite Transaktion – und jeder einfache
 * Schreibbefehl während einer offenen Transaktion – sofort `SQLITE_BUSY`. Ein Busy-Timeout hilft
 * nicht, weil der native Treiber synchron wartet und dabei die Event-Loop blockiert, die die
 * erste Transaktion beenden müsste.
 *
 * Lösung: ein prozessweites Tor (FIFO). Eine Transaktion hält es bis commit/rollback/close;
 * `execute`/`batch`/`executeMultiple`/`migrate` warten, bis keine Transaktion offen ist.
 * Turso (libsql://, https://) ist nicht betroffen und wird nicht verändert.
 */
import type { Client, Transaction, TransactionMode } from "@libsql/client";

/** Sicherheitsnetz gegen Verklemmungen (z. B. äußeres `db` innerhalb einer Transaktion). */
const MAX_WAIT_MS = 15_000;

export function isLocalFileUrl(url: string): boolean {
  return url.startsWith("file:") && !url.includes(":memory:");
}

class Gate {
  private tail: Promise<void> = Promise.resolve();

  /** Wartet, bis das Tor frei ist, und liefert die Freigabe-Funktion (idempotent). */
  async acquire(): Promise<() => void> {
    let release!: () => void;
    const mine = new Promise<void>((resolve) => (release = resolve));
    const previous = this.tail;
    this.tail = previous.then(() => mine);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        console.warn("db_gate_timeout");
        resolve();
      }, MAX_WAIT_MS);
    });
    await Promise.race([previous, timeout]);
    clearTimeout(timer);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      release();
    };
  }
}

function gatedTransaction(tx: Transaction, release: () => void): Transaction {
  return new Proxy(tx, {
    get(target, prop, receiver) {
      if (prop === "commit" || prop === "rollback") {
        return async () => {
          try {
            return await target[prop]();
          } finally {
            release();
          }
        };
      }
      if (prop === "close") {
        return () => {
          try {
            target.close();
          } finally {
            release();
          }
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/** Umhüllt einen Client für eine lokale Datei; andere Clients bleiben unverändert. */
export function gateLocalClient(client: Client, url: string): Client {
  if (!isLocalFileUrl(url)) return client;
  const gate = new Gate();
  const once =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const release = await gate.acquire();
      try {
        return await fn(...args);
      } finally {
        release();
      }
    };
  const wrapped: Partial<Client> = {
    execute: once(client.execute.bind(client)) as Client["execute"],
    batch: once(client.batch.bind(client)) as Client["batch"],
    executeMultiple: once(client.executeMultiple.bind(client)),
    migrate: once(client.migrate.bind(client)),
    transaction: (async (mode?: TransactionMode) => {
      const release = await gate.acquire();
      try {
        return gatedTransaction(await client.transaction(mode), release);
      } catch (error) {
        release();
        throw error;
      }
    }) as Client["transaction"],
  };
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && prop in wrapped) return wrapped[prop as keyof Client];
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
