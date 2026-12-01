import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The handoff line depends on the clock since ticket 0113 (out of hours it
// says when the salon reopens). These tests were written for the in-hours
// line, so they run at a fixed in-hours moment: Tuesday 10:05am Brisbane.
// The after-hours tests pass their own times explicitly.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-01T00:05:00Z")); });
afterAll(() => { vi.useRealTimers(); });
import {
  answerPortalMessage, isJustAcknowledgement, PORTAL_HANDOFF_LINE, portalHandoffLine, portalNextOpening, requiresHuman, unreadForClient, unreadForStaff,
  type PortalChatFacts,
} from "../shared/portalChat";

const facts: PortalChatFacts = {
  clientFirstName: "Toni",
  nextAppointment: { petName: "Millie", whenLabel: "Wed, 14 Oct at 11:30 am", groomerName: "Megs Graham" },
  lastAppointment: { petName: "Cosi", whenLabel: "Wed, 30 Sept" },
  petNames: ["Cosi", "Millie"],
  membershipNames: ["Diamond VIP - SML (0-10kg) x2"],
  salonPhone: "07 3823 4567",
  salonEmail: "info@barkinbeautiful.com.au",
  openingHoursLabel: "We're open Tuesday to Friday, 7:30am to 2:30pm.",
};

describe("the assistant answers only from the client's own record", () => {
  it("gives the next appointment with the groomer", () => {
    const r = answerPortalMessage("when is my next appointment?", facts);
    expect(r.intent).toBe("next_appointment");
    expect(r.handedOff).toBe(false);
    expect(r.body).toContain("Millie");
    expect(r.body).toContain("Wed, 14 Oct at 11:30 am");
    expect(r.body).toContain("Megs Graham");
  });

  it("gives the last visit", () => {
    const r = answerPortalMessage("when did Cosi last come in", facts);
    expect(r.intent).toBe("last_appointment");
    expect(r.handedOff).toBe(false);
    expect(r.body).toContain("Cosi");
  });

  it("lists the pets on file", () => {
    const r = answerPortalMessage("what dogs do i have on file", facts);
    expect(r.body).toBe("We have Cosi and Millie on file for you.");
    expect(r.handedOff).toBe(false);
  });

  it("answers hours and contact details", () => {
    expect(answerPortalMessage("what time do you open?", facts).handedOff).toBe(false);
    expect(answerPortalMessage("what's your phone number", facts).body).toContain("07 3823 4567");
  });

  it("greets without pretending to be a person", () => {
    const r = answerPortalMessage("hi", facts);
    expect(r.intent).toBe("greeting");
    expect(r.body).toContain("Toni");
  });
});

describe("it hands anything risky to a human", () => {
  // The whole point of the scope. Each of these must reach a person.
  const mustEscalate = [
    "how much is a full groom for a labradoodle",
    "can you give me a quote",
    "can I cancel Thursday please",
    "can you reschedule us to next week",
    "can I book Millie in for Friday",
    "Cosi has a rash on her belly, is that normal?",
    "my dog is limping after the groom",
    "she seems unwell today",
    "I want a refund",
    "I'm really unhappy with the last cut",
  ];
  for (const message of mustEscalate) {
    it(`escalates: "${message}"`, () => {
      const r = answerPortalMessage(message, facts);
      expect(r.handedOff).toBe(true);
      expect(r.body).toContain("someone from the salon will message you");
    });
  }

  // A pricing question wearing an appointment question's clothes. The risky
  // check runs first precisely so this cannot slip through as a lookup.
  it("treats 'how much is my next appointment' as pricing, not a lookup", () => {
    const r = answerPortalMessage("how much is my next appointment?", facts);
    expect(r.handedOff).toBe(true);
    expect(r.intent).toBe("needs_human");
  });

  it("never quotes a figure, whatever is asked", () => {
    for (const m of mustEscalate) {
      expect(answerPortalMessage(m, facts).body).not.toMatch(/\$\d/);
    }
  });

  it("escalates anything it simply does not understand", () => {
    const r = answerPortalMessage("do you sell the shampoo you used", facts);
    expect(r.handedOff).toBe(true);
    expect(r.intent).toBe("needs_human");
  });

  it("escalates an empty message rather than answering it", () => {
    expect(answerPortalMessage("   ", facts).handedOff).toBe(true);
  });

  it("hands off membership detail even though it names the plan", () => {
    const r = answerPortalMessage("what does my membership cover?", facts);
    expect(r.body).toContain("Diamond VIP");
    expect(r.handedOff).toBe(true);
  });
});

describe("it is honest when the record is empty", () => {
  const bare: PortalChatFacts = {
    ...facts, nextAppointment: null, lastAppointment: null, petNames: [], membershipNames: [],
  };
  it("says there is no upcoming visit and fetches a human", () => {
    const r = answerPortalMessage("when is my next visit", bare);
    expect(r.body).toContain("can't see an upcoming visit");
    expect(r.handedOff).toBe(true);
  });
  it("does not claim a membership that is not there", () => {
    const r = answerPortalMessage("tell me about my membership", bare);
    expect(r.body).toContain("can't see an active membership");
    expect(r.handedOff).toBe(true);
  });
});

describe("requiresHuman", () => {
  it("is case insensitive", () => {
    expect(requiresHuman("HOW MUCH?")).toBe(true);
    expect(requiresHuman("What time do you open")).toBe(false);
  });
});

describe("unread counts are derived from the messages", () => {
  const msgs = [
    { sender: "client", createdAt: "2026-10-05T01:00:00Z" },
    { sender: "assistant", createdAt: "2026-10-05T01:00:05Z" },
    { sender: "client", createdAt: "2026-10-05T02:00:00Z" },
    { sender: "staff", createdAt: "2026-10-05T03:00:00Z" },
  ];
  it("counts only the other side's messages since the read mark", () => {
    expect(unreadForStaff(msgs, "2026-10-05T01:30:00Z")).toBe(1);
    expect(unreadForClient(msgs, "2026-10-05T01:30:00Z")).toBe(1);
  });
  it("counts everything when never read", () => {
    expect(unreadForStaff(msgs, null)).toBe(2);
    expect(unreadForClient(msgs, null)).toBe(2);
  });
  it("is zero when read after the last message", () => {
    expect(unreadForStaff(msgs, "2026-10-05T04:00:00Z")).toBe(0);
    expect(unreadForClient(msgs, "2026-10-05T04:00:00Z")).toBe(0);
  });
});

describe("isJustAcknowledgement (Andy, 24/11/2026: no handoff reply to a thank-you)", () => {
  it.each([
    "Thank you", "thanks!", "Thanks so much", "thank you so much xx", "Ok", "okay thanks", "Cheers",
    "No worries", "Perfect, thank you", "sounds good", "Great thanks 😊", "👍", "🙏❤️", "ta", "Lovely, see you then",
  ])("treats %j as an acknowledgement", (message) => {
    expect(isJustAcknowledgement(message)).toBe(true);
  });

  it.each([
    "Thanks, can I move Bella to Friday?",
    "thank you, how much is the next groom",
    "Thanks but she has a rash on her belly",
    "ok?",
    "When is my next appointment",
    "Thanks for the groom, could you leave her ears longer next time",
    "",
  ])("still hands %j to the team", (message) => {
    expect(isJustAcknowledgement(message)).toBe(false);
  });
});

describe("after-hours handoff (ticket 0113)", () => {
  // Brisbane is UTC+10. 01/12/2026 is a Tuesday.
  const at = (iso: string) => new Date(iso);
  const tue1005 = at("2026-12-01T00:05:00Z"); // Tue 10:05am, open
  const tue0535 = at("2026-11-30T19:35:00Z"); // Tue 5:35am, before opening
  const tue1730 = at("2026-12-01T07:30:00Z"); // Tue 5:30pm, after closing
  const fri1800 = at("2026-12-04T08:00:00Z"); // Fri 6pm
  const sun1000 = at("2026-12-06T00:00:00Z"); // Sun 10am

  it("is the usual line while the team is in", () => {
    expect(portalNextOpening(tue1005)).toBeNull();
    expect(portalHandoffLine(tue1005)).toBe(PORTAL_HANDOFF_LINE);
  });

  it("says when the team is back, in Andy's wording", () => {
    expect(portalHandoffLine(tue0535)).toBe("Thanks, I've passed this to the team. We're closed right now, so someone will reply after we open at 7:30am today.");
    expect(portalNextOpening(tue1730)).toBe("at 7:30am tomorrow");
    expect(portalNextOpening(fri1800)).toBe("at 7:30am on Tuesday");
    expect(portalNextOpening(sun1000)).toBe("at 7:30am on Tuesday");
  });

  it("drops the leading Thanks when it follows another sentence", () => {
    expect(portalHandoffLine(fri1800, { embedded: true })).toBe("I've passed this to the team. We're closed right now, so someone will reply after we open at 7:30am on Tuesday.");
  });

  it("is what a handed-off chat message gets out of hours", () => {
    const r = answerPortalMessage("can I get a refund", facts, sun1000);
    expect(r.handedOff).toBe(true);
    expect(r.body).toContain("after we open at 7:30am on Tuesday");
    expect(answerPortalMessage("can I get a refund", facts, tue1005).body).toBe(PORTAL_HANDOFF_LINE);
  });

  it("leaves automatic answers alone out of hours", () => {
    const r = answerPortalMessage("when is my next appointment", facts, sun1000);
    expect(r.handedOff).toBe(false);
    expect(r.body).not.toContain("closed");
  });

  it("treats 5pm as closed and 7:30am as open", () => {
    expect(portalNextOpening(at("2026-12-01T07:00:00Z"))).toBe("at 7:30am tomorrow");
    expect(portalNextOpening(at("2026-11-30T21:30:00Z"))).toBeNull();
  });
});
