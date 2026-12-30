import * as courses from "./courses.js";
import { citySigns } from "./signs.js";

export const place = {
  ...courses,
  title: "Beirut Drive",
  city: "Beirut",
  plate: "LIBAN",
  prefixes: ["B", "B", "G", "B", "J", "B", "Z", "B"],
  slogan: "LEBANON",
  district: "Beirut",
  key: "beirut-drive",
  // the colours of a sign with the name of a street: the plate and its letters.
  streetSign: [0x1d5fae, 0xffffff],
  latitude: 33.8938,
  longitude: 35.5018,
  timeZone: "Asia/Beirut",
  utcOffset: 3,
  startHour: 17.5,
  haze: .6e-4,
  mist: 3.5e-4,
  clouds: .50,
  cloudHigh: 1500,
  cloudStart: [28200, 32100],
  routeLabel: "Martyrs’ Square",
  intro: [-0.09, 0.035],
  portraitYaw: -0.1,
  tower: [425, 2918, 60],
  towerName: "Pigeon Rocks",
  // distances along the extended runway centreline, in metres to the threshold.
  approachView(runway, remaining) {
    if (runway !== "17" || remaining <= 0 || remaining > 9500) return;
    if (remaining > 7100) return "Corniche ahead";
    if (remaining > 6150) return "Hamra";
    if (remaining > 4980) return "Raouché on the right";
    if (remaining > 3710) return "Ramlet el Bayda";
    return "Runway 17 ahead";
  },
  taxis: false,
  flight: true,
  regional: true,
  // stony hills in spring, with bushes and pale rock. the houses have flat roofs of concrete
  // or red tiles.
  land: {
    earth: ["stones", "grass", "rock"],
    roofs: [[196, 192, 184], [222, 218, 208], [168, 165, 158], [236, 232, 224], [172, 92, 66], [150, 80, 60]],
    grass: 1,
    stony: 0.5,
    pale: [0.5, 0.47, 0.42],
    snowline: 2350,
    water: { chop: 1, surf: 0.8 },
  },
  rail: false,
  ghosts: false,
  citySigns,
  // zahlé and sidon lie an hour away. their houses stand where they do, with a river and a harbour.
  neighborhoods: async (context) => (await import("./towns.js")).towns(context),
};
