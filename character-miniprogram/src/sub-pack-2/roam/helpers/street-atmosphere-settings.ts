/** Metres / seconds. Shared by every patched street material, in world space. */
export const STREET_ATMOSPHERE = {
  sky: {
    url: '/sub-pack-2/roam/static/sky/backlund-overcast-night.jpg',
    brightness: 1, tint: 0xffffff, rotation: .35,
    horizon: 0x283440, horizonBlend: .12,
  },
  fog: {
    color: 0x5d5e55, horizonColor: 0x283440,
    ground: .08, height: 2.1, heightExponent: 1.45,
    density: .085, maxOpacity: .72, start: 1.4, nearFade: 2.2,
    noiseScale: .20, noiseStrength: 1,
    wind: [-1, -.18], speed: .9,
    // Full-strength coverage includes the entire GLB, including all four corners.
    // Only fade outside the authored city, never inside its ground footprint.
    coveragePadding: 12, edgeFade: 10,
    // A weak upper haze links the distant church to the dark sky; towers stay legible.
    hazeDensity: .008, hazeHeight: 13, hazeMax: .22,
  },
};
