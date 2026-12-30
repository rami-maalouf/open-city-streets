import { place } from "./location.js";

// in open country a highway has paved shoulders beside its mapped width: a narrow one at the middle, and one on
// which a car can stop.
export const shoulders = [0.4, 2];
export const openRoad = ([name, , , one], z) => !!one && !!place.openRoad?.(name, z);
