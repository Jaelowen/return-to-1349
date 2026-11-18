/** Metres / seconds. World-space atmosphere for the Backlund street. */
export const STREET_ATMOSPHERE = {
  sky: {
    url: '/sub-pack-2/roam/static/sky/backlund-overcast-night.jpg',
    brightness: 1, tint: 0xffffff, rotation: .35,
    horizon: 0x283440, horizonBlend: .12,
  },
  fog: {
    ground: -.10, height: 1.45, density: .86,
    // XZ direction of travel, roughly along the east-west high street.
    wind: [-1, -.18], speed: 2.25, roll: 1.45,
    steps: 64, resolutionScale: .5,
    color: 0xc2b598, coveragePadding: 12, edgeFade: 10,
  },
};
