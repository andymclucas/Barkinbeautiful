/**
 * How to get a salon's clients out of the software it is leaving.
 *
 * Researched 01/12/2026 from each vendor's own help centre. Where a vendor
 * documents nothing, the guide says to ask their support rather than
 * inventing a menu path: a wrong instruction to a new customer on day one
 * is worse than an honest "ask them". Menus move; re-check a guide when a
 * salon says it is wrong.
 *
 * What Groomigo imports today is a client list (name, email, mobile) as a
 * CSV, at Migration. Pets and history come across with the done-for-you
 * import.
 */
import type { MigrationSource } from "./salonOnboarding";

export type MigrationGuide = {
  /** Steps in order, as the vendor's screens name them. */
  steps: string[];
  /** Appointment history, which is nearly always a separate report. */
  history?: string;
  /** Who has to do it, or a limit worth knowing. */
  note?: string;
  /** The vendor's own article, for when a menu has moved. */
  source?: string;
};

export const MIGRATION_GUIDES: Record<MigrationSource, MigrationGuide> = {
  moego: {
    steps: [
      "Open MoeGo on a computer (the phone app cannot export).",
      "Go to Client & Pet List.",
      "Press Export Clients. It downloads every client, with their pets, as a CSV file.",
    ],
    history: "Insights → Report library → Appointment List → Download (CSV or Excel). It exports the columns and date range on screen; older accounts may be limited to 30 days per download, and MoeGo support will export longer ranges.",
    note: "You need the owner's login, or a role with \"Export clients to report outside of MoeGo\" ticked.",
    source: "https://help.moego.pet/en/articles/13171141-client-pet-list-overview",
  },
  petlinks: {
    steps: [
      "PetLinx does not publish export instructions.",
      "Email PetLinx support and ask for a full export of your clients and pets as a CSV or Excel file.",
    ],
    note: "If it is easier, choose \"Do it for me\" and we will deal with them.",
  },
  gingr: {
    steps: [
      "Go to Owners & Pets → View All Owners.",
      "Clear any filters, so every owner is listed.",
      "Press Export to CSV, top right. Each owner's pets are listed in the Animals column.",
    ],
    history: "Reports → Reservations by Date: tick \"Export to Excel?\" before running it.",
    note: "You only see the locations your login is allowed.",
    source: "https://support.gingrapp.com/hc/en-us/articles/29226963788685",
  },
  daysmart: {
    steps: [
      "Cloud: More → Reports → All Pets → Export. This gives every pet with its owner as a CSV.",
      "Desktop: Tools → Export to Text File, tick the client and pet tables, then Export.",
    ],
    history: "There is no single report with full history. The owner can ask DaySmart for a complete copy through their Data Retrieval Request Form (about 2 business days, owner only).",
    source: "https://help.daysmartpet.com/en/articles/10706735-reports-management",
  },
  spreadsheet: {
    steps: [
      "Make sure the first row holds the headings: First Name, Last Name, Email, Phone.",
      "Save or download it as CSV (in Excel: File → Save As → CSV).",
    ],
  },
  paper: {
    steps: [
      "Add clients as they come in, from Clients & Pets → New client.",
      "Or type the list into a spreadsheet with First Name, Last Name, Email, Phone and import that.",
    ],
    note: "Got a big book? \"Do it for me\" covers typing it up.",
  },
  other: {
    steps: [
      "Look in the software's Clients or Reports area for Export, Download or Backup.",
      "Choose CSV or Excel. If there is no button, their support can usually send a full export.",
    ],
  },
};

/** Where in Groomigo the file goes once they have it. */
export const IMPORT_PAGE_PATH = "/migration";
