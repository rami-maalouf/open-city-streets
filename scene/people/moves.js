// what the people of the crowd can do, and which clip of the library shows it.
//
// a step is one stride that repeats, tied to the ground it covers. the others are cut from
// a longer clip, from a second on and for some seconds, and blend into their own beginning.
// two names, or two cuts, are for men and for women. carry lays the arms and the head of
// another clip over it, as they are at one moment. a step holds twenty-four poses for each
// second, all others ten.
const step = (from, carry) => ({ from, carry });
const cut = (from, m, f = m, carry) => ({ from, m, f, carry });
const phone = { from: "cell_phone_textmessage", at: 9, bones: ["Head", "Neck", "L", "R"] };
const ear = { from: "cell_phone_talk_01", at: 6, bones: ["Head", "R"] };
const umbrella = { from: "umbrella_idle_01", at: 0.5, bones: ["L"] };
const cup = { from: "drink_idle", at: 0.5, bones: ["R"] };

export const moves = {
  stroll: step("walk_stroll_01"),
  amble: step(["walk_cool_01", "walk_neutral_03"]),
  walk: step("walk_neutral_02"),
  stride: step("walk_neutral"),
  brisk: step("walk_fast_01"),
  hurry: step("walk_fast_02"),
  jog: step("run_slow_01"),
  run: step("run_neutral_01"),
  walkText: step("walk_stroll_01", phone),
  walkCall: step("walk_neutral_02", ear),
  walkCup: step("walk_neutral_02", cup),
  walkUmbrella: step("walk_neutral", umbrella),
  stand: cut("idle_neutral_01", [1, 10]),
  rest: cut("idle_neutral_03", [6, 10]),
  wait: cut("idle_waiting_01", [9, 14], [14, 14]),
  look: cut("idle_look_around_03", [0.7, 10.5], [0.7, 3]),
  text: cut("cell_phone_textmessage", [6, 9]),
  call: cut("cell_phone_talk_01", [5, 12]),
  talk: cut("gestic_talk_neutral_01", [1.5, 12], [5, 12]),
  chat: cut("gestic_talk_relaxed_01", [1.5, 12]),
  listen: cut("gestic_listen_neutral_01", [9, 10]),
  laugh: cut("gestic_laugh_low", [1, 9]),
  photo: cut("take_picture", [2.4, 2.6]),
  wave: cut("wave_01", [0.1, 2.4], [0.7, 2.3]),
  sip: cut("drink_drinking", [1, 9]),
  shelter: cut("idle_neutral_02", [1, 9], [1, 9], umbrella),
  sit: cut("sit_chair_idle_neutral_01", [8, 12]),
  lean: cut("sit_chair_idle_relaxed_01", [9, 12]),
  table: cut("sit_table_idle_neutral_01", [3, 12]),
  think: cut("sit_table_idle_relaxed_01", [6, 12]),
};
