import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwnUploadKey } from "../../src/lib/storage.js";

const user = "11111111-1111-4111-8111-111111111111";
const object = "22222222-2222-4222-8222-222222222222";

test("upload keys must belong to the caller and match the generated shape", () => {
  assert.equal(isOwnUploadKey(user, `uploads/${user}/${object}.jpg`), true);
  assert.equal(isOwnUploadKey(user, `uploads/${object}/${object}.jpg`), false);
  assert.equal(isOwnUploadKey(user, `uploads/${user}/../${object}.jpg`), false);
  assert.equal(isOwnUploadKey(user, `uploads/${user}/${object}.gif`), false);
  assert.equal(isOwnUploadKey(user, `uploads/${user}/${object}.jpg/extra`), false);
});
