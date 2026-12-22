import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlaces } from "../js/app/places.js";

// a history with just enough behaviour: open adds an entry, go moves between them
function fakeHistory() {
  const entries = [null];
  let at = 0;
  return {
    get state() {
      return entries[at];
    },
    replaceState(state) {
      entries[at] = state;
    },
    open() {
      entries.length = ++at;
      entries.push(null);
    },
    go(step) {
      at += step;
    }
  };
}

function fakeSession() {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v) };
}

test("a new page starts fresh, and back and forward return to where each was left", () => {
  const history = fakeHistory();
  const places = createPlaces({ history, session: fakeSession() });
  assert.equal(places.start(), null);
  history.open();
  assert.equal(places.move({ y: 900 }), null);
  history.go(-1);
  assert.deepEqual(places.move({ y: 40 }), { y: 900 });
  history.go(1);
  assert.deepEqual(places.move({ y: 700 }), { y: 40 });
});

test("the same page opened twice keeps two places", () => {
  const history = fakeHistory();
  const places = createPlaces({ history, session: fakeSession() });
  places.start();
  history.open();
  places.move({ y: 1 });
  history.open();
  places.move({ y: 2 });
  history.go(-1);
  assert.deepEqual(places.move({ y: 3 }), { y: 2 });
  history.go(-1);
  assert.deepEqual(places.move({ y: 2 }), { y: 1 });
});

test("a reload restores its own entry only, and refused storage is harmless", () => {
  const history = fakeHistory();
  const session = fakeSession();
  const first = createPlaces({ history, session });
  first.start();
  first.save({ y: 55 });
  assert.deepEqual(createPlaces({ history, session }).start(), { y: 55 });
  history.open();
  assert.equal(createPlaces({ history, session }).start(), null);

  const refuses = () => {
    throw new Error("denied");
  };
  const blocked = createPlaces({ history, session: { getItem: refuses, setItem: refuses } });
  assert.equal(blocked.start(), null);
  blocked.save({ y: 1 });
});
