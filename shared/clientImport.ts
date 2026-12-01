/**
 * Bringing a salon's client list into Groomigo from a file.
 *
 * Andy, 01/12/2026: "build the proper importer for MoeGo". The old screen
 * split each line on commas and expected `firstName`/`phone` headings, so
 * MoeGo's own export — "First name", "Primary contact", notes and
 * addresses full of commas and line breaks — came in mangled, and a second
 * run duplicated every client.
 *
 * This reads MoeGo's "Export clients" CSV, or any spreadsheet saved as CSV
 * with recognisable headings, and plans the import against what the salon
 * already has. Pure functions: the server re-plans from the rows itself
 * before writing, so nothing the browser says is trusted.
 *
 * Clients and their pets only. Appointments are a separate step: MoeGo's
 * booking reports carry several dogs per row and no durations, and the
 * traps in .claude/skills/moego-monday-sync make a naive pass destructive.
 */
import { parseMoegoCsv, parseMoegoPets, phoneMatchKey } from "./moegoImport";

export type ImportFormat = "moego" | "spreadsheet";

export type ImportPet = { name: string; breed: string };

export type ImportClient = {
  /** The file's own line number, so a problem can be found in the sheet. */
  line: number;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  tags: string;
  /** MoeGo's client id, when the file carries one. */
  externalId: string;
  pets: ImportPet[];
};

export type ReadProblem = { line: number; reason: string };

export type ReadResult = {
  format: ImportFormat;
  clients: ImportClient[];
  problems: ReadProblem[];
  /** Headings found, for "we could not find a name column" messages. */
  headings: string[];
};

/** Headings, lowercased with spaces collapsed, that mean each field. */
const HEADINGS: Record<string, string[]> = {
  firstName: ["first name", "firstname", "first", "given name"],
  lastName: ["last name", "lastname", "last", "surname", "family name"],
  fullName: ["client name", "name", "full name", "owner name", "client"],
  phone: ["primary contact", "primary number", "phone", "mobile", "phone number", "mobile number", "mobile phone", "contact number"],
  email: ["email", "email address", "e-mail"],
  address: ["address", "street address", "home address"],
  notes: ["notes", "client notes", "note", "comments"],
  tags: ["tags", "tag"],
  externalId: ["client id", "clientid", "customer id", "id"],
  pets: ["pet(breed)", "pet (breed)", "pets", "pet"],
  petName: ["pet name", "dog name", "dog"],
  breed: ["breed", "pet breed", "dog breed"],
};

function norm(heading: string): string {
  return heading.replace(/^﻿/, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function findColumn(headers: string[], field: keyof typeof HEADINGS): number {
  const wanted = HEADINGS[field];
  return headers.findIndex((h) => wanted.includes(norm(h)));
}

/** Split "Jo Harding" into first and last; one word is a first name alone. */
function splitFullName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return { firstName: parts[0] ?? "", lastName: "" };
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
}

/** Read the file into clients, saying which lines could not be used and why. */
export function readClientFile(text: string): ReadResult {
  const rows = parseMoegoCsv(text);
  if (rows.length === 0) return { format: "spreadsheet", clients: [], problems: [{ line: 1, reason: "The file is empty." }], headings: [] };
  const headers = rows[0];
  const col = (f: keyof typeof HEADINGS) => findColumn(headers, f);
  const c = {
    first: col("firstName"), last: col("lastName"), full: col("fullName"), phone: col("phone"),
    email: col("email"), address: col("address"), notes: col("notes"), tags: col("tags"),
    id: col("externalId"), pets: col("pets"), petName: col("petName"), breed: col("breed"),
  };
  // MoeGo's export is the one with "Primary contact" and "pet(Breed)".
  const format: ImportFormat = headers.some((h) => norm(h) === "primary contact") || headers.some((h) => norm(h) === "pet(breed)") ? "moego" : "spreadsheet";

  const problems: ReadProblem[] = [];
  if (c.first === -1 && c.full === -1) {
    return { format, clients: [], problems: [{ line: 1, reason: "No name column found. Name the columns First Name and Last Name." }], headings: headers };
  }

  const clients: ImportClient[] = [];
  const get = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    // A row whose length differs from the heading row means the parse
    // slipped; its values cannot be trusted (shared/moegoImport.ts).
    if (row.length !== headers.length) {
      problems.push({ line, reason: `Has ${row.length} columns where the heading row has ${headers.length}; skipped rather than guessed.` });
      return;
    }
    let firstName = get(row, c.first);
    let lastName = get(row, c.last);
    if (!firstName && !lastName && c.full >= 0) ({ firstName, lastName } = splitFullName(get(row, c.full)));
    const phone = get(row, c.phone);
    const email = get(row, c.email).toLowerCase();
    if (!firstName && !lastName) {
      if (phone || email) problems.push({ line, reason: "No name." });
      return; // a blank line, or a row with nothing to import
    }
    let pets: ImportPet[] = [];
    if (c.pets >= 0) {
      pets = parseMoegoPets(get(row, c.pets)).map((p) => ({ name: p.name, breed: p.breed }));
    } else if (c.petName >= 0 && get(row, c.petName)) {
      pets = [{ name: get(row, c.petName), breed: get(row, c.breed) }];
    }
    clients.push({
      // Capped to the columns they land in, so one long cell cannot make
      // the server refuse the whole file.
      line, firstName: firstName.slice(0, 100), lastName: (lastName || "-").slice(0, 100),
      phone: phone.slice(0, 30), email: email.slice(0, 320),
      address: get(row, c.address).slice(0, 2000), notes: get(row, c.notes).slice(0, 10000),
      tags: get(row, c.tags).slice(0, 2000), externalId: get(row, c.id).slice(0, 100),
      pets: pets.slice(0, 30).filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim().slice(0, 100), breed: p.breed.trim().slice(0, 100) })),
    });
  });
  return { format, clients, problems, headings: headers };
}

export type ExistingClient = { id: number; firstName: string; lastName: string; phone: string | null; email: string | null; externalId: string | null };
export type ExistingPet = { id: number; clientId: number; name: string };

export type PlannedClient =
  | { action: "create"; row: ImportClient; newPets: ImportPet[] }
  | { action: "match"; row: ImportClient; clientId: number; matchedBy: "id" | "phone" | "email"; newPets: ImportPet[] }
  | { action: "skip"; row: ImportClient; reason: string };

export type ImportPlan = {
  items: PlannedClient[];
  counts: { newClients: number; matchedClients: number; newPets: number; skipped: number };
};

/**
 * What importing these rows would do, against what the salon already has.
 *
 * A client is matched by MoeGo id, then phone, then email (the order the
 * MoeGo scripts settled on). A row matching two different clients is
 * skipped, never guessed. A matched client is not overwritten; only its
 * pets that are missing by name are added. So running the same file twice
 * adds nothing the second time.
 *
 * Two rows in the file for the same person (same phone or email) become
 * one client.
 */
export function planClientImport(rows: ImportClient[], existing: { clients: ExistingClient[]; pets: ExistingPet[] }, areaCode = "07"): ImportPlan {
  const byId = new Map<string, number[]>();
  const byPhone = new Map<string, number[]>();
  const byEmail = new Map<string, number[]>();
  const add = (map: Map<string, number[]>, key: string, id: number) => {
    if (!key) return;
    const list = map.get(key) ?? [];
    if (!list.includes(id)) list.push(id);
    map.set(key, list);
  };
  for (const c of existing.clients) {
    add(byId, (c.externalId ?? "").trim(), c.id);
    add(byPhone, phoneMatchKey(c.phone, areaCode), c.id);
    add(byEmail, (c.email ?? "").trim().toLowerCase(), c.id);
  }
  const petNames = new Map<number, Set<string>>();
  for (const p of existing.pets) {
    const set = petNames.get(p.clientId) ?? new Set<string>();
    set.add(p.name.trim().toLowerCase());
    petNames.set(p.clientId, set);
  }

  // Rows already seen in this file, so a person listed twice is created once.
  const inFile = new Map<string, number>();
  const items: PlannedClient[] = [];

  for (const row of rows) {
    const keys = [
      row.externalId && `id:${row.externalId}`,
      phoneMatchKey(row.phone, areaCode) && `phone:${phoneMatchKey(row.phone, areaCode)}`,
      row.email && `email:${row.email}`,
    ].filter(Boolean) as string[];
    const earlier = keys.map((k) => inFile.get(k)).find((i) => i !== undefined);
    if (earlier !== undefined) {
      const first = items[earlier];
      if (first.action !== "skip") {
        const have = new Set([...first.newPets.map((p) => p.name.toLowerCase())]);
        for (const p of row.pets) if (!have.has(p.name.toLowerCase())) { first.newPets.push(p); have.add(p.name.toLowerCase()); }
      }
      items.push({ action: "skip", row, reason: `Same person as line ${first.row.line}; their pets were added there.` });
      continue;
    }

    const candidates: Array<{ by: "id" | "phone" | "email"; ids: number[] }> = [
      { by: "id", ids: row.externalId ? byId.get(row.externalId) ?? [] : [] },
      { by: "phone", ids: byPhone.get(phoneMatchKey(row.phone, areaCode)) ?? [] },
      { by: "email", ids: row.email ? byEmail.get(row.email) ?? [] : [] },
    ];
    const hit = candidates.find((c) => c.ids.length > 0);
    let item: PlannedClient;
    if (hit && hit.ids.length > 1) {
      item = { action: "skip", row, reason: `Matches ${hit.ids.length} existing clients by ${hit.by}; check them and add by hand.` };
    } else if (hit) {
      const clientId = hit.ids[0];
      const have = petNames.get(clientId) ?? new Set<string>();
      item = { action: "match", row, clientId, matchedBy: hit.by, newPets: dedupePets(row.pets).filter((p) => !have.has(p.name.toLowerCase())) };
    } else {
      item = { action: "create", row, newPets: dedupePets(row.pets) };
    }
    const index = items.push(item) - 1;
    for (const k of keys) inFile.set(k, index);
  }

  const counts = { newClients: 0, matchedClients: 0, newPets: 0, skipped: 0 };
  for (const i of items) {
    if (i.action === "create") counts.newClients++;
    else if (i.action === "match") counts.matchedClients++;
    else counts.skipped++;
    if (i.action !== "skip") counts.newPets += i.newPets.length;
  }
  return { items, counts };
}

function dedupePets(pets: ImportPet[]): ImportPet[] {
  const seen = new Set<string>();
  return pets.filter((p) => {
    const k = p.name.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The most rows one import takes; a bigger list goes in parts. */
export const MAX_IMPORT_ROWS = 5000;
