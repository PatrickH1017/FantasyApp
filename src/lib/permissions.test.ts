import { describe, expect, it } from "vitest";
import { assignableRoles, canBan, canChangeRole, canDelete, canModerate, canSetRole, canViewAs, isAdmin, viewableRoles } from "./permissions";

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

  it("only an admin or a trusted member changes roles, and never their own", () => {
    const user = { id: "u1", role: "USER" as const };
    expect(canChangeRole(mod, user)).toBe(false);
    expect(canChangeRole(admin, user)).toBe(true);
    expect(canChangeRole(admin, { id: "a1", role: "ADMIN" as const })).toBe(false);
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
    expect(viewableRoles("ADMIN")).toEqual(["TRUSTED", "MODERATOR", "USER"]);
    expect(viewableRoles("TRUSTED")).toEqual(["MODERATOR", "USER"]);
    expect(viewableRoles("MODERATOR")).toEqual(["USER"]);
    expect(viewableRoles("USER")).toEqual([]);
  });
});

describe("trusted members", () => {
  const admin = { id: "a", role: "ADMIN" as const };
  const trusted = { id: "t", role: "TRUSTED" as const };
  const mod = { id: "m", role: "MODERATOR" as const };
  const user = { id: "u", role: "USER" as const };

  it("moderate like a moderator", () => {
    expect(canModerate(trusted)).toBe(true);
    expect(canDelete(trusted, "someone-else")).toBe(true);
  });

  it("make and unmake moderators, but not other trusted members", () => {
    expect(canSetRole(trusted, user, "MODERATOR")).toBe(true);
    expect(canSetRole(trusted, mod, "USER")).toBe(true);
    expect(canSetRole(trusted, user, "TRUSTED")).toBe(false);
    expect(canSetRole(trusted, { id: "t2", role: "TRUSTED" }, "USER")).toBe(false);
    expect(assignableRoles(trusted, user)).toEqual(["USER", "MODERATOR"]);
    expect(assignableRoles(admin, user)).toEqual(["USER", "MODERATOR", "TRUSTED"]);
  });

  it("never touch an admin, the admin role, or themselves", () => {
    expect(canSetRole(admin, { id: "a2", role: "ADMIN" }, "USER")).toBe(false);
    expect(canSetRole(admin, user, "ADMIN")).toBe(false);
    expect(canSetRole(trusted, { id: "t", role: "TRUSTED" }, "USER")).toBe(false);
    expect(assignableRoles(mod, user)).toEqual([]);
  });

  it("suspend anyone below them and nobody above", () => {
    expect(canBan(trusted, mod)).toBe(true);
    expect(canBan(trusted, user)).toBe(true);
    expect(canBan(trusted, { id: "t2", role: "TRUSTED" })).toBe(false);
    expect(canBan(trusted, admin)).toBe(false);
    expect(canBan(mod, trusted)).toBe(false);
    expect(canBan(mod, user)).toBe(true);
  });
});
