import { describe, expect, it } from "vitest";
import { canBan, canChangeRole, canDelete, canModerate, canViewAs, isAdmin, viewableRoles } from "./permissions";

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

describe("canBan", () => {
  const admin = { id: "a", role: "ADMIN" as const };
  const mod = { id: "m", role: "MODERATOR" as const };
  const user = { id: "u", role: "USER" as const };

  it("mods and the admin can suspend regular users; users can't", () => {
    expect(canBan(mod, user)).toBe(true);
    expect(canBan(admin, user)).toBe(true);
    expect(canBan(user, { id: "x", role: "USER" })).toBe(false);
    expect(canBan(null, user)).toBe(false);
  });

  it("nobody suspends themselves or the admin; only the admin suspends a mod", () => {
    expect(canBan(mod, mod)).toBe(false);
    expect(canBan(admin, admin)).toBe(false);
    expect(canBan(mod, admin)).toBe(false);
    expect(canBan(mod, { id: "m2", role: "MODERATOR" })).toBe(false);
    expect(canBan(admin, mod)).toBe(true);
  });
});

describe("view as", () => {
  it("only ever lowers the role", () => {
    expect(canViewAs("ADMIN", "MODERATOR")).toBe(true);
    expect(canViewAs("ADMIN", "USER")).toBe(true);
    expect(canViewAs("MODERATOR", "USER")).toBe(true);
    expect(canViewAs("MODERATOR", "ADMIN")).toBe(false);
    expect(canViewAs("USER", "MODERATOR")).toBe(false);
    expect(canViewAs("ADMIN", "ADMIN")).toBe(false);
  });
  it("lists the previews each role gets", () => {
    expect(viewableRoles("ADMIN")).toEqual(["MODERATOR", "USER"]);
    expect(viewableRoles("MODERATOR")).toEqual(["USER"]);
    expect(viewableRoles("USER")).toEqual([]);
  });
});
