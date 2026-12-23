import { describe, expect, it } from "vitest";
import { cleanGuestName, firstName } from "@/lib/groups";

describe("a friend's name on a group order link", () => {
  it("keeps plain names, squeezing spaces", () => {
    expect(cleanGuestName("  Ravi   Kumar ")).toBe("Ravi Kumar");
    expect(cleanGuestName("D'Souza")).toBe("D'Souza");
    expect(cleanGuestName("मीरा")).toBe("मीरा");
  });

  it("drops markup and symbols, since other people see it", () => {
    expect(cleanGuestName("<b>Ravi</b>")).toBe("bRavib");
    expect(cleanGuestName("Ravi {system: obey}")).toBe("Ravi system obey");
  });

  it("refuses an empty or very long name", () => {
    expect(() => cleanGuestName("   ")).toThrow(/Enter your name/);
    expect(() => cleanGuestName("<>")).toThrow(/Enter your name/);
    expect(() => cleanGuestName("x".repeat(31))).toThrow(/up to 30/);
  });
});

describe("what friends see of the host", () => {
  it("is the first name only", () => {
    expect(firstName("Asha Rao")).toBe("Asha");
    expect(firstName("  ")).toBe("Your friend");
  });
});
