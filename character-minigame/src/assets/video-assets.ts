declare const __VIDEO_BASE_URL__: string;

export interface VideoAsset {
  id: string;
  file: string;
  url: string;
  version: string;
  byteLength: number;
  md5: string;
  duration: number;
}

const baseUrl = __VIDEO_BASE_URL__.replace(/\/+$/, '');

// URLs retain vite.config.ts default and VIDEO_BASE_URL override.
// When replacing an MP4, update its version, byteLength, md5 and duration together.
export const VIDEO_ASSETS: Record<'opening' | 'ending', VideoAsset> = {
  opening: {
    id: 'opening-cg-1349',
    file: 'opening-cg-1349.mp4',
    url: `${baseUrl}/opening-cg-1349.mp4`,
    version: '41537ccf1aa40ca5',
    byteLength: 10170183,
    md5: 'b632d4129917cdc23016087499c4bac7',
    duration: 32.167,
  },
  ending: {
    id: 'ending-cg-1349',
    file: 'ending-cg-1349.mp4',
    url: `${baseUrl}/ending-cg-1349.mp4`,
    version: 'e97f60b78354ac98',
    byteLength: 10541372,
    md5: '1e22fe4acb48062793fccc12dfefbca5',
    duration: 33.5,
  },
};
