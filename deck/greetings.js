// each voice opens with a greeting. the rest can include a cue for where or when it fits.
const men = [
  {
    names: ["Ali", "Tariq", "Dev"],
    lines: [
      ["what-you-saying", "Yo, what’re you saying, brodie? You good?"],
      ["missed-stop", "I look down for a second. Two twos, I missed my stop."],
      ["patty-spot", "Yo, I’m marved. You know a good patty spot?"],
      ["linking", "Hey, it’s you! Where we linking?"],
      ["kicks", "Nah, those kicks are clean, still."],
      ["stepped-out", "Yo, I just stepped out. Two twos, it’s pouring.", "rain"],
      ["brick", "Fam, it’s brick out here. I can’t feel my hands.", "snow"],
      ["mans-needs-coffee", "Yo, how’re you up this early? Mans needs a coffee.", "morning"],
      ["last-train", "Yo, you know when the last train is?", "night"],
    ],
  },
  {
    names: ["Mateo", "Kai", "Leo"],
    lines: [
      ["crodie", "Wagwan, crodie? You been good?"],
      ["mandem", "Yo, brodie, you just missed the mandem."],
      ["tap-on", "Mans taps on, two twos, the bus is out of service."],
      ["plaza", "Yo, reach the plaza. We’re grabbing shawarma."],
      ["say-less", "Say less, fam. I got you."],
      ["timmies", "Yo, where’s the nearest Timmies? I’m getting soaked.", "rain"],
    ],
  },
  {
    names: ["Sam", "Min"],
    lines: [
      ["in-time", "Ayy, what’s good, fam? I haven’t seen you in time!"],
      ["five-minutes", "He said five minutes. Two twos, I’ve been here an hour."],
      ["streetcar", "I’m so cheesed. That was my streetcar!"],
      ["rate-the-fit", "Okay, I see you! I rate the fit."],
      ["socks", "Fam, my socks are soaked. I’m going home.", "rain"],
      ["ice", "Watch the ice! I nearly ate it back there.", "snow"],
      ["ferry", "You reaching the island? Save me a spot on the ferry.", "lake"],
      ["shawarma", "Hey, you know a shawarma spot that’s still open?", "night"],
    ],
  },
  {
    names: ["Alex"],
    lines: [
      ["bud", "Oh hey, bud! You alright?"],
      ["three-streetcars", "I waited forever. Two twos, three streetcars show up."],
      ["slow-down", "Brodie, slow down! Where’s the fire?", "running"],
      ["salt", "I swear they salted every sidewalk but this one.", "snow"],
      ["tims", "Morning! Want anything from Tim’s?", "morning"],
      ["tower", "Look at the tower tonight. That’s sick, eh?", "lights"],
    ],
  },
];
const women = [
  {
    names: ["Priya", "Sasha", "Riley"],
    lines: [
      ["waved", "Brodie, I waved at you from across the street!"],
      ["minute", "Oh my gosh, what’re you saying? It’s been a minute!"],
      ["one-thing", "I went in for one thing. Two twos, I spent a bill."],
      ["whole-fit", "Okay, the whole fit? That’s tough, still."],
      ["kensington", "You tryna link later? We’re all going to Kensington."],
      ["hair", "Nah, I just did my hair. I’m calling an Uber.", "rain"],
      ["boots", "Fam, I’m slipping and sliding in these boots.", "snow"],
      ["jays", "You got Jays tickets? Stop, I’m so jealous!", "dome"],
      ["class", "You’re up early! You heading to class?", "morning"],
      ["text-me", "Hey! Text me when you get home, okay?", "night"],
    ],
  },
  {
    names: ["Amara", "Nadia", "Noor", "Jules"],
    lines: [
      ["wagwan", "Wagwan, fam? Where’ve you been hiding?"],
      ["fries", "I blinked. Two twos, my fries are gone."],
      ["doubles", "Yo, I’m marved. Let’s get doubles."],
      ["jacket", "I rate the jacket. Where’d you get it?", "cold"],
      ["brampton", "My girl said she’s outside. She’s still in Brampton."],
      ["car-wash", "This rain’s got me cheesed. I just washed my car.", "rain"],
      ["bundle-up", "It’s proper cold out here. Bundle up, eh?", "snow"],
      ["breeze", "You feel that breeze off the lake? So nice, still.", "lake"],
      ["tims-run", "Morning! You want a coffee? I’m making a Tim’s run.", "morning"],
      ["list", "You reaching tonight? I’ll put you on the list.", "night"],
    ],
  },
  {
    names: ["Grace", "Ivy"],
    lines: [
      ["ahlie", "It’s bare busy today, ahlie?"],
      ["trek", "You walked all the way here? That’s a trek and a half."],
      ["extra-patty", "Hey, you want a bite? I got an extra patty."],
      ["umbrella", "Oh, perfect. I left my umbrella on the streetcar.", "rain"],
      ["walk", "Hey, you heading down to the lake? I’ll walk with you.", "lake"],
    ],
  },
];

export const greetingFiles = [...men, ...women].flatMap(({ lines }) =>
  lines.map(([clip]) => "greetings/" + clip + ".mp3"),
);

function toronto(pose, hour, start, seed, kind, recent) {
  const voices = kind === "women" ? women : men;
  const { names, lines } = voices[seed % voices.length];
  const nearDome = Math.hypot(pose.x - start[0], pose.z - start[1]) < 240;
  const night = hour >= 20 || hour < 5;
  const cues = {
    rain: pose.sky === "rain",
    snow: pose.sky === "snow",
    cold: pose.cold,
    morning: hour >= 5 && hour < 11,
    night,
    dome: nearDome,
    lights: night && nearDome,
    lake: pose.x > -120 && pose.x < 450 && pose.z > -1600 && pose.z < 200,
    running: pose.speed > 1,
  };
  const eligible = lines.filter(([, , cue]) => !cue || cues[cue]);
  // avoid hearing the same story twice, even from two neighbours with the same voice.
  const fresh = eligible.filter(([clip]) => !recent.includes(clip));
  const choices = fresh.length ? fresh : eligible.filter(([clip]) => clip !== recent.at(-1));
  const [clip, text] = recent.length ? choices[(seed >>> 8) % choices.length] : lines[0];
  recent.push(clip);
  if (recent.length > 3) recent.shift();
  return { name: names[(seed >>> 16) % names.length], text, clip };
}

const names = ["Ali", "Riley", "Amara", "Jules", "Min", "Sasha", "Mateo", "Kai",
  "Nadia", "Sam", "Ivy", "Dev", "Alex", "Grace", "Noor", "Tariq", "Priya", "Leo"];

export function createReplies(place) {
  const recent = [];
  return (pose, person, hour, kind) => {
    const seed = person.style >>> 0;
    const name = names[seed % names.length];
    // a mission owns the conversation. groups of friends use talk for their animation instead.
    if (typeof person.talk === "function") {
      const text = person.talk();
      if (text != null) return { name, text };
    }
    if (place.key === "toronto-drive") return toronto(pose, hour, place.start, seed, kind, recent);

    const lines = [
      "Hey! How’s your day going?",
      "Oh, hi! I was miles away.",
      "Hi there! Enjoy the walk.",
      "Hey, good to see a friendly face.",
      "Hi! Just stretching my legs.",
    ];
    if (pose.sky === "rain") lines.push("Hi! Hope you packed an umbrella.");
    else if (pose.sky === "snow") lines.push("Hey! Good day for hot chocolate.");
    else if (hour >= 18 || hour < 5) lines.push("Evening! I love the city lights.");
    else if (hour < 12) lines.push("Morning! Coffee run for me.");
    return { name, text: lines[(seed >>> 8) % lines.length] };
  };
}
