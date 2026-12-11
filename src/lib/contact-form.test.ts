import assert from "node:assert/strict";
import test from "node:test";
import { contactIsValid, CONTACT_VALIDATION_MESSAGE } from "@/lib/contact-form";

test("contact validation accepts a short real note and rejects a blank or broken email", () => {
  assert.equal(
    contactIsValid({ name: "Sam Rivera", email: "sam@example.com", message: "Need a hand with access." }),
    true,
  );
  assert.equal(contactIsValid({ name: "S", email: "sam@example.com", message: "Need a hand with access." }), false);
  assert.equal(contactIsValid({ name: "Sam Rivera", email: "not-an-email", message: "Need a hand with access." }), false);
  assert.equal(contactIsValid({ name: "Sam Rivera", email: "sam@example.com", message: "Short" }), false);
  assert.match(CONTACT_VALIDATION_MESSAGE, /name, email, and message/);
  assert.doesNotMatch(CONTACT_VALIDATION_MESSAGE, /mailbox is not connected/i);
});
