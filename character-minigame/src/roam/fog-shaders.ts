// World-space density and Beer–Lambert integration adapted from fog-demo, cd92a06.
export const fullscreenVertex = `
out vec2 screenUv;
void main() {
  screenUv = position.xy * .5 + .5;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

const volume = `
precision highp sampler3D;
uniform sampler3D noiseField;
uniform sampler2D sceneDepth;
uniform mat4 worldFromView, viewFromClip;
uniform vec2 wind, windTravel, center, halfSize;
uniform float fogTime, billowTime, rollTime, alongPhase, roll, ground, height, density, edgeFade, clearFrontX, clearWidth;
uniform int steps;
uniform vec3 fogColor;
uniform vec3 lamps[LAMP_COUNT];

vec3 windCoord(vec3 p, float stretch) {
  vec3 dir = vec3(wind.x, 0., wind.y);
  return p + dir * dot(p, dir) * (stretch - 1.);
}
vec3 drift(float angle, float rate) {
  vec2 travel = cos(angle) * windTravel + sin(angle) * vec2(-windTravel.y, windTravel.x);
  return -vec3(travel.x, 0., travel.y) * rate;
}
float densityAt(vec3 p) {
  vec2 margin = halfSize - abs(p.xz - center);
  float edge = smoothstep(0., edgeFade, min(margin.x, margin.y));
  p.y -= ground;
  float t = billowTime;
  vec3 billow = vec3(sin(p.z*.075 + t*.90 + p.y*.055),
                     sin(p.x*.068 - t*.72 + p.y*.04),
                     sin((p.x+p.z)*.050 + t*.58)) * (.016 * roll);
  // Overturn the noise domain in the vertical wind plane. Neighbouring
  // filaments rise and fall out of phase as the bank travels down the street.
  vec2 crosswind = vec2(-wind.y, wind.x);
  float along = dot(p.xz, wind) - alongPhase;
  float across = dot(p.xz, crosswind);
  float phase = along*.72 + .9*sin(across*.53 + t) + p.y*1.7;
  vec3 q = p;
  q.xz += wind * (.65*roll*cos(phase));
  q.y += .38*roll*sin(phase);
  vec3 mediumCoord = windCoord(q * vec3(1.,2.,1.), .42) * .064
                   + drift(.32, .035) + billow*.65 + vec3(0., rollTime*.003, 0.);
  float medium = textureLod(noiseField, mediumCoord, 0.).r;
  vec3 largeCoord = windCoord(q * vec3(1.,2.15,1.), .30) * .028
                  + drift(0., .0084) + billow + (medium-.5)*.055 + vec3(0., rollTime*.0015, 0.);
  float large = textureLod(noiseField, largeCoord, 0.).r;
  float fine1 = textureLod(noiseField, windCoord(q*vec3(1.,2.2,1.),.16)*.095
              + drift(-.26,.053) + billow*1.65 + vec3(.02,rollTime*.004,0.), 0.).r;
  float fine2 = textureLod(noiseField, windCoord(q*vec3(1.,2.,1.),.22)*.15
              + drift(.62,.088) + billow*2. + vec3(.27,0.,.61), 0.).r;
  float body = .60*large + .40*medium;
  float detail = .65*fine1 + .35*fine2;
  // Swells follow the large field throughout the city, with gaps between banks.
  float bank = smoothstep(.32, .61, body);
  float d = clamp((body - .16)*1.9, 0., 1.);
  d = clamp((d - detail*.50*(1.-d*.55))/.50, 0., 1.);
  float tuft = .46*large + .22*medium + .32*fine1;
  float top = height * mix(.42+.38*tuft, .90+.68*(.38+.62*fine2), bank);
  float h = clamp(p.y / top, 0., 1.);
  float profile = (1.-smoothstep(.70,1.,h)) * mix(1., (1.-h)*(1.-h), .55);
  float crest = mix(1., smoothstep(.26,.74,detail), smoothstep(.48,.94,h)*.46);
  float inCathZ = (1. - smoothstep(-47.4, -46.8, p.z)) * smoothstep(-78.8, -77.8, p.z);
  float inCathX = 1. - smoothstep(9.8, 10.5, abs(p.x));
  float outdoorMask = mix(1., .08, inCathZ * inCathX);
  // World-space west-to-east clearing front driven by the storm gust.
  // Everything west of clearFrontX remains clear; soft noisy edge pushes fog east.
  float frontRipple = (medium - .5) * 6.8 + sin(p.z * .22 + fogTime * 1.4) * 1.6;
  float clearMask = smoothstep(clearFrontX - clearWidth * .5, clearFrontX + clearWidth * .5, p.x + frontRipple);
  return smoothstep(0.,.82,d*profile*crest) * mix(.16,1.,bank) * edge * outdoorMask * clearMask;
}

vec4 march(vec2 uv, float rawDepth) {
  vec4 view = viewFromClip * vec4(uv*2.-1., rawDepth*2.-1., 1.);
  vec3 toSurface = mat3(worldFromView) * (view.xyz / view.w);
  float sceneDistance = length(toSurface);
  vec3 ray = toSurface / sceneDistance;
  vec3 eye = worldFromView[3].xyz;
  vec3 lo = vec3(center.x-halfSize.x, ground, center.y-halfSize.y);
  vec3 hi = vec3(center.x+halfSize.x, ground+1.65*height, center.y+halfSize.y);
  vec3 invRay = mix(vec3(-1.), vec3(1.), greaterThanEqual(ray, vec3(0.))) / max(abs(ray), vec3(1e-7));
  vec3 a = (lo-eye)*invRay, b = (hi-eye)*invRay;
  vec3 entry = min(a,b), leave = max(a,b);
  float start = max(0., max(entry.x,max(entry.y,entry.z)));
  float end = min(sceneDistance, min(leave.x,min(leave.y,leave.z)));
  vec4 fog = vec4(0.,0.,0.,1.);
  if (end <= start || density <= 0.) return fog;
  // Cover even the longest grazing ray. Integrate the exact last segment.
  float stride = max(height*.07, (end-start)/float(steps));
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
  for (int i=0; i<steps; ++i) {
    float t = start + float(i)*stride;
    float ds = min(stride, end-t);
    if (ds <= 0. || fog.a < .015) break;
    vec3 p = eye + ray*(t+jitter*ds);
    float d = densityAt(p);
    if (d < .001) continue;
    float h = clamp((p.y-ground)/height, 0., 1.);
    float low = 1.-smoothstep(.07,.92,h);
    float alpha = 1.-exp(-d*density*.115*(1.+.85*low)*ds);
    float towardLight = densityAt(p+vec3(-.72,.68,.42));
    float shadow = exp(-4.2*towardLight);
    float rim = smoothstep(.02,.40,d-towardLight);
    vec3 light = fogColor*(.22+.46*h+.55*shadow+.56*rim);
    // Gently shift ground mist to serene cool lunar-silver on Saint Samuel plaza without touching main street fog.
    float plazaZ = 1. - smoothstep(-43.0, -35.5, p.z);
    float plazaX = 1. - smoothstep(10.5, 15.0, abs(p.x));
    light = mix(light, vec3(.66, .75, .89) * (.26 + .48*h + .52*shadow + .54*rim), plazaZ * plazaX * .78);
    for (int j=0; j<LAMP_COUNT; ++j) {
      vec3 offset = lamps[j]-p;
      float attenuation = max(0.,1.-dot(offset,offset)/40.);
      light += vec3(.38,.19,.066)*attenuation*attenuation;
    }
    fog.rgb += fog.a*alpha*light;
    fog.a *= 1.-alpha;
  }
  return fog;
}`;

export const fogFragment = volume + `
in vec2 screenUv;
out vec4 fragColor;
void main() { fragColor = march(screenUv, texture(sceneDepth, screenUv).r); }`;

export const compositeFragment = volume + `
in vec2 screenUv;
out vec4 fragColor;
#define gl_FragColor fragColor
uniform sampler2D sceneColor, fogLayer;
uniform vec2 clipPlanes;
float eyeDepth(float d) {
  return clipPlanes.x*clipPlanes.y / (clipPlanes.y-d*(clipPlanes.y-clipPlanes.x));
}
void main() {
  float rawDepth = texture(sceneDepth,screenUv).r;
  float centerZ = eyeDepth(rawDepth);
  vec2 size = vec2(textureSize(fogLayer,0));
  vec2 grid = screenUv*size-.5;
  vec2 nearest = floor(grid+.5);
  float total = 0.;
  vec4 fog = vec4(0.);
  for (int y=-1; y<=1; ++y) for (int x=-1; x<=1; ++x) {
    vec2 tap = nearest+vec2(x,y);
    vec2 uv = (clamp(tap,vec2(0.),size-1.)+.5)/size;
    float dz = abs(eyeDepth(texture(sceneDepth,uv).r)-centerZ);
    float spatial = exp(-1.7*dot(tap-grid,tap-grid));
    float w = spatial * (1.-smoothstep(.025,.08+centerZ*.035,dz))/(.035+dz);
    fog += texture(fogLayer,uv)*w;
    total += w;
  }
  // Thin silhouettes can miss every low-resolution depth sample.
  if (total > .0001) fog /= total;
  else fog = march(screenUv, rawDepth);
  fragColor = vec4(texture(sceneColor,screenUv).rgb * fog.a + fog.rgb, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const blitFragment = `
in vec2 screenUv;
out vec4 fragColor;
#define gl_FragColor fragColor
uniform sampler2D sceneColor;
void main() {
  fragColor = vec4(texture(sceneColor, screenUv).rgb, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
