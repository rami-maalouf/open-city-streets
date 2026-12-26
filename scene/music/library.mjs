// where each city keeps the songs that its build ships as deck/radio.
import { join, resolve } from "node:path";
import { dials } from "../../deck/radio-dial.js";

const root = resolve(import.meta.dir, "../..");
export const cities = {
  toronto: "toronto-drive",
  nyc: "midtown-drive",
  beirut: "beirut-drive",
  dubai: "dubai-drive",
  sf: "sf-drive",
  calgary: "calgary-drive",
};

// the toronto game packs all of deck/, so the other cities keep their songs out of it.
export const radioFolder = (city) =>
  city === "toronto" ? join(root, "deck/radio") : join(root, "scene", city, "radio");

export const radioFiles = (city) =>
  dials[cities[city]].stations.flatMap(({ tracks }) => tracks.map(({ file }) => file));
