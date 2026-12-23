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
  // stony hills with dry grass, bushes and pale rock.
  land: { earth: ["stones", "grass", "rock"], grass: 1, stony: 0.5, pale: [0.5, 0.47, 0.42], snowline: 2350, water: { chop: 1, surf: 0.8 } },
  rail: false,
  surveys: false,
  ghosts: false,
  citySigns,
};
