import { describe, expect, it } from "vitest";
import { canChangeRole, canDelete, canModerate, isAdmin } from "./permissions";

const user = { id: "u1", role: "USER" as const };
const mod = { id: "m1", role: "MODERATOR" as const };
const admin = { id: "a1", role: "ADMIN" as const };

describe("permissions", () => {
  it("only mods and the admin moderate", () => {
    expect(canModerate(null)).toBe(false);
    expect(canModerate(user)).toBe(false);
    expect(canModerate(mod)).toBe(true);
    expect(canModerate(admin)).toBe(true);
    expect(isAdmin(mod)).toBe(false);
    expect(isAdmin(admin)).toBe(true);
  });

  it("authors delete their own, mods delete anything, anonymous deletes nothing", () => {
    expect(canDelete(null, "u1")).toBe(false);
    expect(canDelete(user, "u1")).toBe(true);
    expect(canDelete(user, "someone-else")).toBe(false);
    expect(canDelete(user, null)).toBe(false); // bot-seeded thread
    expect(canDelete(mod, "someone-else")).toBe(true);
    expect(canDelete(mod, null)).toBe(true);
  });

  it("only the admin changes roles, and never their own", () => {
    expect(canChangeRole(mod, "u1")).toBe(false);
    expect(canChangeRole(admin, "u1")).toBe(true);
    expect(canChangeRole(admin, "a1")).toBe(false);
  });
});
