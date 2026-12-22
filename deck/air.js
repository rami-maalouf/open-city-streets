// shader code for the sky and the air, shared by the dome and everything under it.

// the colour of open sky along a ray. the dome draws it and the glass towers
// reflect it, so both agree on the clouds, the hour and where the sun stands.
export const skyLight = `
  vec2 uv = equirectUv(ray);
  // replace the photographed sun with nearby cloud detail.
  vec3 source = textureLod(clouds, uv, 0.).rgb;
  float solarPatch = 1.0 - smoothstep(.035, .12, length((uv-vec2(.595, .767)) * vec2(1.4,1.)));
  source = min(source,vec3(2.0));
  if (solarPatch > 0.) {
    source = mix(source, textureLod(clouds, uv - vec2(.13, 0.), 0.).rgb, solarPatch);
  }
  float elevation = clamp(ray.y, 0., 1.);
  float horizon = exp(-elevation * 5.);
  float scatter = dot(ray,sunDirection);
  float facing = max(0., scatter);
  float cloud = smoothstep(.09,.8,source.r);
  vec3 sky = source * vec3(1.29,1.4,1.51);
  if (daylight < 1.) {
    vec3 midnight = mix(vec3(.024,.035,.063),vec3(.002,.004,.015),smoothstep(0.,.6,elevation));
    midnight += cloud * vec3(.007,.009,.015);
    sky = mix(midnight,sky,daylight);
  }
  float rise = 0.;
  if (twilight > 0.) {
    rise = facing * facing;
    rise *= rise;
    vec3 warm = mix(vec3(.055,.116,.26),mix(vec3(.51,.29,.24),vec3(1.08,.35,.10),facing),horizon);
    warm += vec3(1.4,.34,.055)*rise*(.36+horizon);
    warm *= .68+cloud*.70;
    warm += vec3(.22,.065,.086)*cloud;
    sky = mix(sky,warm,twilight*.89);
  }
  if (scatter > 0.) {
    float sun = 1.0 - smoothstep(.004,.007,length(ray-sunDirection));
    float glow = pow(facing, 265.) + .27 * pow(facing,18.);
    vec3 fire = mix(vec3(1.,.39,.095),vec3(1.,.91,.7),daylight);
    sky += fire * (sun*10. + glow*1.9) * (1.-.58*cloud) * smoothstep(-.06,.04,sunDirection.y);
  } else {
    float moon = 1.0 - smoothstep(.006,.008,length(ray+sunDirection));
    sky += vec3(.82,.89,1.) * (moon*2.5+.066*pow(-scatter,320.)) * (1.-cloud*.85);
  }
`;

// distant air takes the fog colour and brightens towards a low sun. the dome's
// horizon uses the same colour, so the edge of the city never shows a seam.
// hazeGlow is added after tone mapping, like the fog itself.
export const haze = `
  uniform vec3 hazeSun;
  uniform vec3 hazeGlow;
  vec3 hazeColour(vec3 ray) {
    float facing = max(0.,dot(ray,hazeSun));
    facing *= facing;
    return min(vec3(1.),fogColor + hazeGlow * (.35*facing + .65*facing*facing*facing));
  }
`;
