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
export const characters = [];
