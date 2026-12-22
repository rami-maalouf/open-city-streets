// saved garages and room messages use the original ids. both 911 variants share a switchable wing.
export const vehicleFiles = {
  gt: "porsche-911-gt3.glb",
  sedan: "bmw-m3.glb",
  trail: "amg-g63.glb",
};
export const trafficFiles = [vehicleFiles.sedan, vehicleFiles.trail];

export const vehicles = [
  ["gt", "Porsche 911 GT3 Touring", "Coupé", "Quick shifts, sharp turn-in", "#dc283a"],
  ["sedan", "BMW M3", "Sedan", "Balanced grip and power", "#158577"],
  ["trail", "Mercedes-AMG G 63", "SUV", "Softer ride, heavier steering", "#f6fbfc"],
  ["track", "Porsche 911 GT3", "Track", "Rear wing, race brakes and shorter shifts", "#ff751e"],
];

export const finishes = [
  ["Carmine", "#dc283a"],
  ["Cobalt", "#2852db"],
  ["Papaya", "#ff751e"],
  ["Juniper", "#158577"],
  ["Glacier", "#f6fbfc"],
  ["Solar", "#ffca28"],
  ["Storm", "#6899c7"],
  ["Graphite", "#343b48"],
];

export const isPaint = hex => finishes.some(([, color]) => color === hex);

// each character borrows an unlocked handling profile and has a fixed livery.
export const characters = [
  { id: "pip", name: "Pip", role: "Honey courier", vehicle: "sedan", paint: "#ffca28" },
  { id: "tide", name: "Tide", role: "Manta racer", vehicle: "gt", paint: "#2852db" },
  { id: "fern", name: "Fern", role: "Forest ranger", vehicle: "trail", paint: "#158577" },
];
