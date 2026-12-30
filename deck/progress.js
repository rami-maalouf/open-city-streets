import { hosted } from "./hosted.js";

const driver = number => Number.isSafeInteger(number) && number > 0;
const legacyOwner = "six:legacy-driver";
const profileKey = (number, key) => number ? "six:driver:" + number + ":" + key : key;

// the old game kept every driver's results together. one verified profile can
// still use those records, without copying large ghosts or removing old keys.
function read(storage, number, key) {
  const value = storage.getItem(profileKey(number, key));
  if (!number || value !== null) return value;
  const old = storage.getItem(key);
  if (old === null) return null;
  if (storage.getItem(legacyOwner) === null) storage.setItem(legacyOwner, String(number));
  return storage.getItem(legacyOwner) === String(number) ? old : null;
}

// guest entries live only in this page. the feature that owns each record
// also knows how to combine it with a returning driver's personal best.
export function createProgress({ guest, number, storage }) {
  const session = new Map();
  const disk = () => storage ?? globalThis.localStorage;
  let savingFor;
  return {
    getItem(key) {
      return guest ? session.get(key)?.value ?? null : read(disk(), number, key);
    },
    setItem(key, value, merge) {
      if (guest) session.set(key, { value, merge });
      else disk().setItem(profileKey(number, key), value);
    },
    removeItem(key) {
      if (guest) return session.delete(key);
      // clearing a poster must not bring back the one from the old game.
      if (number) disk().setItem(profileKey(number, key), "null");
      else disk().removeItem(key);
    },
    saveGuestProgress(target) {
      if (!guest || !driver(target) || (savingFor && savingFor !== target))
        throw Error("Expected the signed-in driver");
      savingFor = target;
      // a failed write keeps all entries available for a retry in this tab.
      for (const [key, { value, merge }] of session) {
        const old = read(disk(), target, key);
        let previous;
        try { previous = JSON.parse(old); } catch {}
        const next = previous != null && merge ? JSON.stringify(merge(previous, JSON.parse(value))) : value;
        if (next !== old) disk().setItem(profileKey(target, key), next);
      }
    },
  };
}

const meta = name => globalThis.document?.querySelector?.('meta[name="' + name + '"]')?.content;
const number = Number(meta("six-driver-number"));
export const guest = meta("six-guest") === "1" || (hosted && !driver(number));
export const progress = createProgress({
  guest,
  number: driver(number) ? number : null,
});
export const { saveGuestProgress } = progress;
