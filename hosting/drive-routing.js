// the authenticated game uuid keeps refreshes and sign-out on the same socket host.
// district boundaries never require a browser to change its connection.
export function driveKey(account) {
  return "toronto:drivers:" + account[0].toLowerCase();
}

export const driveHost = (env, account) => env.DRIVES.getByName(driveKey(account), { locationHint: "enam" });
