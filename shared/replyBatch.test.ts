import { describe, expect, it } from "vitest";
import { appointmentsAnsweredByReply } from "./inboundReplyAction";

const at = (iso: string) => new Date(iso);
// Two dogs on Wednesday 6 January, 1:15 pm and 1:30 pm Brisbane.
const starts = new Map<number, Date>([
  [1, at("2027-01-06T13:15:00+10:00")],
  [2, at("2027-01-06T13:30:00+10:00")],
  [3, at("2027-01-08T10:00:00+10:00")],
]);

describe("appointmentsAnsweredByReply", () => {
  it("covers both dogs when each got its own reminder in the same run", () => {
    expect(appointmentsAnsweredByReply({
      texts: [
        { appointmentId: 2, sentAt: at("2027-01-02T09:00:05+10:00") },
        { appointmentId: 1, sentAt: at("2027-01-02T09:00:01+10:00") },
      ],
      starts,
    }).sort()).toEqual([1, 2]);
  });

  it("leaves out a booking on another day, even from the same run", () => {
    expect(appointmentsAnsweredByReply({
      texts: [
        { appointmentId: 2, sentAt: at("2027-01-02T09:00:05+10:00") },
        { appointmentId: 3, sentAt: at("2027-01-02T09:00:03+10:00") },
      ],
      starts,
    })).toEqual([2]);
  });

  it("leaves out an older text about the same day", () => {
    expect(appointmentsAnsweredByReply({
      texts: [
        { appointmentId: 2, sentAt: at("2027-01-04T09:00:00+10:00") },
        { appointmentId: 1, sentAt: at("2027-01-02T09:00:00+10:00") },
      ],
      starts,
    })).toEqual([2]);
  });

  it("answers nothing when the newest text is about a past booking", () => {
    expect(appointmentsAnsweredByReply({
      texts: [{ appointmentId: 9, sentAt: at("2027-01-02T09:00:00+10:00") }],
      starts,
    })).toEqual([]);
  });
});
