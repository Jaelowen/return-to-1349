declare const __WALK_MODEL_URL__: string;
declare const __STREET_MODEL_URL__: string;
declare const __CATHEDRAL_MODEL_URL__: string;

export interface ModelAsset {
  id: string;
  version: string;
  url: string;
  byteLength: number;
  md5: string;
}

// URLs retain vite.config.ts defaults and WALK_MODEL_URL / STREET_MODEL_URL / CATHEDRAL_MODEL_URL overrides.
// When replacing a GLB, update its version, byteLength and md5 together.
export const MODEL_ASSETS: Record<'street'|'cathedral'|'character', ModelAsset> = {
  street: {
    id: 'backlund-street', version: '9b94e16bbd18587a', url: __STREET_MODEL_URL__,
    byteLength: 44793504, md5: '2efb8dbeb9e2667a43131bfe47becbf1',
  },
  cathedral: {
    id: 'saint-samuel-cathedral', version: 'e8b2a8647d644a2e', url: __CATHEDRAL_MODEL_URL__,
    byteLength: 6536088, md5: '849711a9ba0b2522f337bb121f870dda',
  },
  character: {
    id: 'audrey-walk-variants', version: '6153975afb69f4da', url: __WALK_MODEL_URL__,
    byteLength: 18073824, md5: '0cf9e7ed1ca910e16ef69d37cfee9f8a',
  },
};
