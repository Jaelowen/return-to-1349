/** Metres, seconds and linear light intensities; all atmosphere/audio tuning lives here. */
export const NIGHT = {
  sky: 0x283440,
  ambient: { sky: 0xa3b5cf, ground: 0x434853, intensity: .9, moon: .48 },
  lamps: [
    { name: 'south-corner', x: -5.2, y: 3.5, z: 3.94, power: 46, range: 7.2 },
    { name: 'number-22', x: -10.55, y: 3.5, z: -3.75, power: 44, range: 7 },
    { name: 'west-street', x: -21, y: 3.5, z: -3.75, power: 36, range: 6.8 },
    { name: 'east-north', x: 12, y: 3.5, z: -3.75, power: 42, range: 7 },
    { name: 'east-south', x: 7.8, y: 3.5, z: 3.94, power: 44, range: 7.2 },
  ],
  windows: { power: 7, range: 4.2, maxLights: 4, fadeStart: 12, fadeEnd: 18,
    paneColor: 0x936b42, emission: 0xe8af65, emissionIntensity: .8, occupiedIntensity: .58 },
  rain: { count: 1350, radius: 11, height: 8, speed: 3.8, slantX: -.13, slantZ: .035,
    length: .23, width: .012, opacity: .34, lampBrightness: 1.1, nearFade: 1.3, edgeFade: 3 },
  audio: { streetVolume: .55, umbrellaVolume: .23, footstepVolume: .50, minStepTravel: .075,
    // Real skinned dark-leather shoe sole enters contact at frames 20/44 (24fps).
    // Sample impacts follow their short 35–65ms natural attack; all three clips share legs.
    contacts: [{ phase: 20/48, foot: 'left' }, { phase: 44/48, foot: 'right' }] },
};
