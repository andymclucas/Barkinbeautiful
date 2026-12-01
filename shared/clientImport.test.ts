import { describe, expect, it } from "vitest";
import { planClientImport, readClientFile } from "./clientImport";

// The shape of MoeGo's "Export clients" CSV: every value quoted, TAB then
// comma between them, notes and addresses carrying commas and line breaks.
const MOEGO = [
  `"First name"\t,"Last name"\t,"Primary contact"\t,"email"\t,"address"\t,"tags"\t,"notes"\t,"pet(Breed)"`,
  `"Jo"\t,"Harding"\t,"0412 345 678"\t,"Jo@Example.com"\t,"1 Main St, Brisbane QLD"\t,"VIP"\t,"Gate code 1234,\nback door"\t,"Toddy(Lhasa Apso),Saffron(saffie)(Border Collie)"`,
  `"Bob"\t,"O'Brien, Jr"\t,"+61 400 000 002"\t,""\t,""\t,""\t,""\t,"Jose'e(Chihuahua (Long Coat))"`,
].join("\n");

describe("reading a client file", () => {
  it("reads MoeGo's export, commas and line breaks inside quotes included", () => {
    const r = readClientFile(MOEGO);
    expect(r.format).toBe("moego");
    expect(r.problems).toEqual([]);
    expect(r.clients).toHaveLength(2);
    expect(r.clients[0]).toMatchObject({
      firstName: "Jo", lastName: "Harding", phone: "0412 345 678", email: "jo@example.com",
      address: "1 Main St, Brisbane QLD", tags: "VIP", notes: "Gate code 1234,\nback door",
      pets: [{ name: "Toddy", breed: "Lhasa Apso" }, { name: "Saffron", breed: "Border Collie" }],
    });
    expect(r.clients[1]).toMatchObject({ lastName: "O'Brien, Jr", pets: [{ name: "Jose'e", breed: "Chihuahua (Long Coat)" }] });
  });

  it("reads an ordinary spreadsheet with its own headings, and a combined name column", () => {
    const r = readClientFile("Client Name,Mobile,Email Address,Dog Name,Breed\n\"Dave Smith, Jnr\",0400000004,d@x.com,Rex,Kelpie\n");
    expect(r.format).toBe("spreadsheet");
    expect(r.clients[0]).toMatchObject({ firstName: "Dave Smith,", lastName: "Jnr", phone: "0400000004", pets: [{ name: "Rex", breed: "Kelpie" }] });
  });

  it("says so when there is no name column, and skips a row whose columns slipped", () => {
    expect(readClientFile("Phone,Email\n0400,x@y.z").problems[0].reason).toMatch(/No name column/);
    const r = readClientFile("First name,Last name,Phone\nA,B,1\nC,D\n");
    expect(r.clients).toHaveLength(1);
    expect(r.problems[0]).toMatchObject({ line: 3 });
  });
});

describe("planning an import against what the salon already has", () => {
  const rows = readClientFile(MOEGO).clients;

  it("creates everyone in an empty salon, with their pets", () => {
    const plan = planClientImport(rows, { clients: [], pets: [] });
    expect(plan.counts).toEqual({ newClients: 2, matchedClients: 0, newPets: 3, skipped: 0 });
  });

  it("matches by phone across formats, adds only missing pets, and so adds nothing on a second run", () => {
    const existing = {
      clients: [{ id: 10, firstName: "Jo", lastName: "Harding", phone: "+61412345678", email: null, externalId: null }],
      pets: [{ id: 1, clientId: 10, name: "toddy" }],
    };
    const plan = planClientImport(rows, existing);
    expect(plan.items[0]).toMatchObject({ action: "match", clientId: 10, matchedBy: "phone", newPets: [{ name: "Saffron" }] });
    const again = planClientImport(rows, {
      clients: [...existing.clients, { id: 11, firstName: "Bob", lastName: "O'Brien, Jr", phone: "0400000002", email: null, externalId: null }],
      pets: [...existing.pets, { id: 2, clientId: 10, name: "Saffron" }, { id: 3, clientId: 11, name: "Jose'e" }],
    });
    expect(again.counts).toMatchObject({ newClients: 0, newPets: 0 });
  });

  it("skips a row that matches two existing clients rather than guessing", () => {
    const plan = planClientImport(rows, {
      clients: [
        { id: 1, firstName: "Jo", lastName: "A", phone: "0412345678", email: null, externalId: null },
        { id: 2, firstName: "Jo", lastName: "B", phone: "0412 345 678", email: null, externalId: null },
      ],
      pets: [],
    });
    expect(plan.items[0]).toMatchObject({ action: "skip", reason: expect.stringMatching(/2 existing clients/) });
  });

  it("makes one client of a person listed twice, gathering their pets", () => {
    const twice = readClientFile("First name,Last name,Phone,Pet name\nJo,Harding,0412345678,Toddy\nJo,Harding,0412 345 678,Rex\n").clients;
    const plan = planClientImport(twice, { clients: [], pets: [] });
    expect(plan.counts).toEqual({ newClients: 1, matchedClients: 0, newPets: 2, skipped: 1 });
  });
});
