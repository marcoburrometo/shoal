import { describe, expect, it } from "vitest";
import { isStale, parseClientMessage } from "./index";

describe("protocol", () => {
  it("drops stale epochs and sequences", () => {
    const last = { epoch: 2, sequence: 10 };
    expect(isStale(last, { epoch: 1, sequence: 99 })).toBe(true);
    expect(isStale(last, { epoch: 2, sequence: 10 })).toBe(true);
    expect(isStale(last, { epoch: 2, sequence: 11 })).toBe(false);
    expect(isStale(last, { epoch: 3, sequence: 1 })).toBe(false);
  });
  it("rejects malformed client input", () => {
    expect(parseClientMessage("nope")).toBeNull();
    expect(parseClientMessage('{"type":"feed","commandId":"a","x":"1","z":2}')).toBeNull();
    expect(parseClientMessage('{"type":"join","roomId":"demo","protocol":1}')).not.toBeNull();
  });
});
