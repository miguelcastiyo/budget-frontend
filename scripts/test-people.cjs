// People: who has access, which invites are still waiting, the words each row shows,
// the invite request and its errors. These are the pure rules the Settings > People page shows.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const people = require("../app/settings/invites/_lib/people.ts")

const now = new Date(2026, 11, 10, 12, 0, 0)
const day = 24 * 60 * 60 * 1000
const at = (offsetDays) => new Date(now.getTime() + offsetDays * day).toISOString()
function invite(id, patch) {
  return { invite_id: id, invitee_name: `Person ${id}`, email: `${id}@example.com`, role: "member", status: "pending", expires_at: at(5), created_at: at(-2), accepted_at: null, accepted_user_id: null, accepted_user_name: null, accepted_user_role: null, accepted_user_active: null, ...patch }
}

// Grouping
const list = [
  invite("dana", { status: "accepted", accepted_at: at(-60), accepted_user_id: "u1", accepted_user_name: "Dana Lee", accepted_user_role: "member", accepted_user_active: true }),
  invite("sam", { status: "accepted", accepted_at: at(-90), accepted_user_id: "u2", accepted_user_name: "Sam Ortiz", accepted_user_role: "admin", accepted_user_active: true }),
  invite("gone", { status: "accepted", accepted_at: at(-30), accepted_user_id: "u3", accepted_user_role: "member", accepted_user_active: false }),
  invite("alex", { expires_at: at(5) }),
  invite("soon", { expires_at: at(1) }),
  invite("jo", { status: "expired", expires_at: at(-10), created_at: at(-17) }),
  invite("stale", { status: "pending", expires_at: at(-3), created_at: at(-10) }),
  invite("old", { status: "expired", expires_at: at(-31) }),
  invite("cancelled", { status: "revoked" }),
  invite("again1", { status: "expired", email: "Again@example.com", expires_at: at(-5), created_at: at(-12) }),
  invite("again2", { email: "again@example.com", created_at: at(-1), expires_at: at(6) }),
]
const groups = people.groupPeople(list, now)
assert.deepEqual(groups.people.map((item) => item.invite_id), ["sam", "dana"], "active people, oldest first; removed people left out")
assert.deepEqual(groups.invited.map((item) => item.invite_id), ["soon", "alex", "again2", "stale", "jo"], "pending by expiry, then expired newest first; cancelled, old and re-sent left out")
assert.equal(people.effectiveStatus(invite("x", { expires_at: at(-0.01) }), now), "expired", "a pending invite past its date counts as expired")
const twice = people.groupPeople([
  invite("a", { status: "accepted", accepted_user_id: "u9", accepted_at: at(-5), accepted_user_active: true }),
  invite("b", { status: "accepted", accepted_user_id: "u9", accepted_at: at(-4), accepted_user_active: true }),
], now)
assert.equal(twice.people.length, 1, "one row per person")
assert.equal(people.groupPeople([invite("o", { status: "accepted", accepted_user_role: "owner", accepted_user_active: true })], now).people.length, 0)

// Words
assert.equal(people.expiryLine(invite("a", { expires_at: at(5) }), now), "Expires in 5 days")
assert.equal(people.expiryLine(invite("a", { expires_at: at(1) }), now), "Expires tomorrow")
assert.equal(people.expiryLine(invite("a", { expires_at: at(0.2) }), now), "Expires today")
assert.equal(people.expiryLine(invite("a", { status: "expired", expires_at: new Date(2026, 10, 30, 9).toISOString() }), now), "Expired Nov 30")
assert.equal(people.joinedLine(invite("a", { accepted_at: new Date(2026, 9, 2).toISOString() }), now), "Joined Oct 2")
assert.equal(people.shortDate(new Date(2025, 9, 2).toISOString(), now), "Oct 2, 2025", "the year shows outside this year")
assert.equal(people.roleLabel("admin"), "Admin")
assert.equal(people.roleLabel("owner"), "Owner")
assert.equal(people.roleLabel(null), "Member")
assert.equal(people.initials("Dana Lee"), "DL")
assert.equal(people.initials("  sam  "), "S")
assert.equal(people.initials(""), "?")
assert.equal(people.firstName("Dana Lee"), "Dana")
assert.equal(people.lowerFirst("Joined Oct 2"), "joined Oct 2")

// The invite
assert.equal(people.expiryFromPreset(7, now), new Date(now.getTime() + 7 * day).toISOString())
assert.equal(people.expiryFromPreset(1, now), new Date(now.getTime() + day).toISOString())
assert.ok(Date.parse(people.expiryFromPreset(30, now)) < now.getTime() + 30 * day, "30 days stays inside the server's limit")
assert.ok(Date.parse(people.expiryFromPreset(30, now)) > now.getTime() + 29.99 * day)
const draft = { ...people.emptyDraft(), name: "  Alex Morgan ", email: " alex@example.com " }
assert.equal(people.emptyDraft().days, 7)
assert.equal(people.emptyDraft().role, "member")
assert.equal(people.draftProblem(people.emptyDraft()), "Add their name.")
assert.equal(people.draftProblem({ ...draft, email: "alex" }), "Add an email address that works.")
assert.equal(people.draftProblem({ ...draft, subject: " " }), "The email needs a subject and a message.")
assert.equal(people.draftProblem(draft), null)
assert.deepEqual(people.inviteRequest({ ...draft, role: "admin", days: 1 }, now), { invitee_name: "Alex Morgan", email: "alex@example.com", role: "admin", expires_at: at(1), email_subject: people.DEFAULT_SUBJECT, email_body: people.DEFAULT_BODY })
const again = people.draftFromInvite(invite("jo", { invitee_name: "Jo Park", email: "jo@example.com", role: "admin" }))
assert.deepEqual([again.name, again.email, again.role, again.days], ["Jo Park", "jo@example.com", "admin", 7], "Invite again starts from the old invite")

// Errors
assert.equal(people.peopleErrorMessage({ status: 429, error: { message: "Too many attempts. Try again in 10 minutes." } }, "x"), "Too many invites in a short time. Try again in 10 minutes.")
assert.equal(people.peopleErrorMessage({ status: 429, error: { message: "" } }, "x"), "Too many invites in a short time. Try again in a few minutes.")
assert.equal(people.peopleErrorMessage({ status: 422, error: { message: "Request validation failed", details: [{ field: "email", message: "must be a valid email" }] } }, "x"), "Email must be a valid email.")
assert.equal(people.peopleErrorMessage({ status: 404, error: { message: "Invitation not found" } }, "x"), "That invite or account is gone already. The list has been refreshed.")
assert.equal(people.peopleErrorMessage({ status: 403, error: { message: "Forbidden" } }, "x"), "Only the owner can do that.")
assert.equal(people.peopleErrorMessage(new Error("network"), "We couldn't send the invite."), "We couldn't send the invite.")
// Loading the list: a 404 is the list missing, not an invite that is gone.
assert.equal(people.peopleLoadErrorMessage({ status: 404, error: { message: "Not found" } }, "We couldn't load the people you invited."), "We couldn't load the people you invited.")
assert.equal(people.peopleLoadErrorMessage({ status: 403, error: { message: "Forbidden" } }, "x"), "Only the owner can do that.")
assert.equal(people.peopleLoadErrorMessage(new Error("network"), "We couldn't load the people you invited."), "We couldn't load the people you invited.")

console.log("test-people: ok")
