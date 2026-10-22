import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_ACCESS, roleCanAccess, roleHome } from "../src/utils/roleAccess.js";

test("role groups match the fixed BBS authorization model", () => {
  assert.deepEqual(ROLE_ACCESS.customer, ["customer"]);
  assert.deepEqual(ROLE_ACCESS.staff, ["staff"]);
  assert.deepEqual(ROLE_ACCESS.operations, ["admin", "staff"]);
  assert.deepEqual(ROLE_ACCESS.admin, ["admin"]);
});

test("role checks separate customer, staff operations, and admin management", () => {
  assert.equal(roleCanAccess("customer", ROLE_ACCESS.customer), true);
  assert.equal(roleCanAccess("staff", ROLE_ACCESS.customer), false);
  assert.equal(roleCanAccess("staff", ROLE_ACCESS.operations), true);
  assert.equal(roleCanAccess("customer", ROLE_ACCESS.operations), false);
  assert.equal(roleCanAccess("admin", ROLE_ACCESS.operations), true);
  assert.equal(roleCanAccess("staff", ROLE_ACCESS.admin), false);
  assert.equal(roleCanAccess("admin", ROLE_ACCESS.admin), true);
});

test("denied and post-login destinations are role appropriate", () => {
  assert.equal(roleHome("customer"), "/home");
  assert.equal(roleHome("staff"), "/admin/orders");
  assert.equal(roleHome("admin"), "/dashboard");
  assert.equal(roleHome("user"), "/home");
});
