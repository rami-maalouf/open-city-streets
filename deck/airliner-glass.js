// rain on a pane of an aircraft: drops that stand on the ground, and at speed long threads
// that the wind drives over the glass. every drop shows the view upside down.

// p counts metres along the glass, way is where the wind pushes, and since tells how many
// seconds ago a wiper has cleaned the place. it gives the slope of the water and its share.
export const rainOnGlass = `
  float spray(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 bead(vec2 p, float size, float time, float since) {
    vec2 id = floor(p / size), at = fract(p / size) - .5;
    float seed = spray(id), life = fract(seed * 7. + time * (.15 + .3 * seed)), radius = (.1 + .3 * seed * seed) * smoothstep(0., .12, life);
    vec2 off = at - (vec2(spray(id + 3.1), spray(id + 5.7)) - .5) * (1. - 2. * radius);
    float far = length(off * vec2(1., .86)) / max(radius, .001);
    float there = step(spray(id + 9.2) * 2.2, wetness) * step(seed * .9, since);
    return vec3(off / max(radius, .001), 1. - smoothstep(.82, 1., far)) * there * step(life, .93);
  }
  vec3 rainOn(vec2 p, vec2 way, float speed, float time, float since) {
    vec3 water = bead(p, .011, time, since);
    if (water.z < .5) water = bead(p + 7.3, .0065, time * 1.3, since);
    if (water.z < .5) water = bead(p + 3.9, .021, time * .8, since * .5);
    // threads: a head that runs, and small drops that it leaves behind.
    vec2 q = vec2(dot(p, vec2(-way.y, way.x)), dot(p, way));
    float lane = floor(q.x / .024), seed = spray(vec2(lane, 1.7));
    float run = .05 + speed * (.012 + .018 * seed), along = q.y + seed * 5. - time * run, reach = .3 + .5 * seed;
    float piece = floor(along / reach), part = fract(along / reach);
    float bent = (spray(vec2(lane, piece)) - .5) * .009 + .0022 * sin(q.y * 70. + seed * 40.);
    float off = (fract(q.x / .024) - .5) * .024 - bent, wide = .0009 + .0016 * smoothstep(.75, .97, part) * step(part, .985);
    float there = step(spray(vec2(lane, piece + .5)), .75 * wetness) * smoothstep(.0, .5, part) * step(.35, since);
    float thread = (1. - smoothstep(wide * .7, wide, abs(off))) * there * step(.25 + .5 * (1. - part), .5 + .5 * sin(along * 520.) + smoothstep(.6, .8, part));
    if (thread > water.z) water = vec3(vec2(-way.y, way.x) * off / wide, thread);
    return water;
  }
`;
