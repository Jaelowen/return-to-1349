declare const __WALK_MODEL_URL__: string;
declare const __STREET_MODEL_URL__: string;

export interface ModelAsset {
  id: string;
  version: string;
  url: string;
  byteLength: number;
  md5: string;
}

// URLs retain vite.config.ts defaults and WALK_MODEL_URL / STREET_MODEL_URL overrides.
// When replacing a GLB, update its version, byteLength and md5 together.
export const MODEL_ASSETS: Record<'street'|'character', ModelAsset> = {
  street: {
    id: 'backlund-street', version: '4327384ec2b6cd4b', url: __STREET_MODEL_URL__,
    byteLength: 61850244, md5: '5e77499375658949451fa45ab995e6cb',
  },
  character: {
    id: 'audrey-walk-variants', version: '6153975afb69f4da', url: __WALK_MODEL_URL__,
    byteLength: 18073824, md5: '0cf9e7ed1ca910e16ef69d37cfee9f8a',
  },
};
