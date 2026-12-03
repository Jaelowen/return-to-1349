/// <reference types="vite/client" />

declare module '*.glsl' {
  const value: string;
  export default value;
}

declare module '*.vert' {
  const value: string;
  export default value;
}

declare module '*.frag' {
  const value: string;
  export default value;
}

declare const __WALK_MODEL_URL__: string;
declare const __STREET_MODEL_URL__: string;
declare const __CATHEDRAL_MODEL_URL__: string;
declare const __AUDIO_BASE_URL__: string;
declare const __VIDEO_BASE_URL__: string;
