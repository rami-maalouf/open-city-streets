// saved garages and room messages use the original ids. both 911 variants share a switchable wing.
export const vehicleFiles = {
  gt: "porsche-911-gt3.glb",
  sedan: "bmw-m3.glb",
  trail: "amg-g63.glb",
};
export const trafficFiles = [vehicleFiles.sedan, vehicleFiles.trail];

export const vehicles = [
  ["gt", "Porsche 911 GT3 Touring", "Coupé", "Quick shifts, sharp turn-in", "#343b48"],
  ["sedan", "BMW M3 Competition", "Sedan", "Balanced grip and power", "#158577"],
  ["trail", "Mercedes-AMG G 63", "SUV", "Softer ride, heavier steering", "#f6fbfc"],
  ["track", "Porsche 911 GT3", "Track", "Fixed wing, more grip in fast corners", "#dc283a"],
];

export const finishes = [
  ["Carmine red", "#dc283a"],
  ["Shark blue", "#2852db"],
  ["Lava orange", "#ff751e"],
  ["Isle of Man green", "#158577"],
  ["GT silver", "#f6fbfc"],
  ["Racing yellow", "#ffca28"],
  ["Brooklyn grey", "#6899c7"],
  ["Agate grey", "#343b48"],
];

export const isPaint = hex => finishes.some(([, color]) => color === hex);

// each film car borrows a regular handling profile. the source artwork and
// livery stay fixed, while a missing download falls back to that profile's car.
const filmCar = (id, asset, name, role, vehicle, paint) => ({
  id, asset, name, role, vehicle, paint, fixedLivery: true,
});
export const characters = [
  filmCar("mcqueen", "lightning-mcqueen", "Lightning McQueen", "Rust-eze · #95", "gt", "#d52b1e"),
  filmCar("tow-mater", "tow-mater", "Tow Mater", "Radiator Springs", "trail", "#8b6a45"),
  filmCar("sally", "sally", "Sally Carrera", "Radiator Springs · 911", "gt", "#4c8fc7"),
  filmCar("doc-hudson", "doc-hudson", "Doc Hudson", "Fabulous Hudson Hornet", "sedan", "#254b75"),
  filmCar("sarge", "sarge", "Sarge", "Radiator Springs · Jeep", "trail", "#68734a"),
  filmCar("fillmore", "fillmore", "Fillmore", "Radiator Springs · Van", "trail", "#6d9b61"),
  filmCar("guido", "guido", "Guido", "Casa Della Tires", "sedan", "#4c8fc7"),
  filmCar("cruz-ramirez", "cruz-ramirez", "Cruz Ramirez", "Dinoco · #51", "gt", "#e3b834"),
  filmCar("jackson-storm", "jackson-storm", "Jackson Storm", "IGNTR · #20", "gt", "#252a36"),
  filmCar("snot-rod", "snot-rod", "Snot Rod", "Delinquent Road Hazards", "sedan", "#d95b28"),
  filmCar("dj", "dj", "DJ", "Delinquent Road Hazards", "sedan", "#3c8ba4"),
  filmCar("shu-todoroki", "shu-todoroki", "Shu Todoroki", "World Grand Prix · #7", "gt", "#d9dce2"),
  filmCar("bobby-swift", "bobby-swift", "Bobby Swift", "Octane Gain · #19", "gt", "#71518e"),
  filmCar("larry-rv", "larry-rv", "Larry RV", "Piston Cup fan", "trail", "#d9d8cb"),
  filmCar("leak-less-52", "leak-less-52", "Claude Scruggs", "Leak Less · #52", "gt", "#e1bd32"),
  filmCar("rpm-64", "rpm-64", "Winford Rutherford", "RPM · #64", "gt", "#d6b73c"),
];
