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
  // the car radio. the songs are the same in every city, under names from the place itself.
  radio: {
    brand: "CORNICHE",
    names: { lounge: "Corniche Lounge" },
    songs: {
      afterhours: [["Corniche Glow", "Sea Breeze Club"], ["Last Service", "Gemmayzeh Blue"]],
      junction: [["Southbound Glass", "Cedar North"], ["Warm Signal", "Velour Index"]],
      islands: [["Raouché Point", "June Jasmine"], ["Lanterns on the Sea", "The Balconies"]],
      boombap: [["Hamra Cypher", "Crate Souk"], ["Rewind Mile", "Mar Mikhael Tape"]],
      dub: [["Harbour Dub", "Zaitunay Selectors"], ["Badaro Riddim", "Mina Dub Crew"]],
      lounge: [["Sunday Coffee Bossa", "The Rooftop Trio"], ["Rowboat Slow", "Mavis Lantern"]],
      club: [["Charles Helou Drive", "Dora Machine"], ["Blue Night Rooftop", "Bliss Circuit"]],
    },
    skyline: "M0 49V36h5v5h5V31h7v11h6v-6h5v13h3q0-17 9-20 11-3 15 6 2 6 3 14h4l2-11 5-2 3 13v23H0zM40 51q0-10 5-10t5 10z",
  },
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
};
