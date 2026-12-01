import { defineConfig } from 'weapp-vite/config';
import threePlatformAdapter from '@minisheep/three-platform-adapter/plugin';
import glsl from 'vite-plugin-glsl';
import { visualizer } from 'rollup-plugin-visualizer';
import * as path from "node:path";
import createMpChunkSplitterPlugin from "@minisheep/vite-plugin-mp-chunk-splitter";

export default defineConfig({
  define: {
    __WALK_MODEL_URL__: JSON.stringify(process.env.WALK_MODEL_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audrey-walk-variants.glb'),
    __STREET_MODEL_URL__: JSON.stringify(process.env.STREET_MODEL_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/backlund-street.glb'),
    __CATHEDRAL_MODEL_URL__: JSON.stringify(process.env.CATHEDRAL_MODEL_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/saint-samuel-cathedral.glb'),
    __AUDIO_BASE_URL__: JSON.stringify(process.env.AUDIO_BASE_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio'),
    __VIDEO_BASE_URL__: JSON.stringify(process.env.VIDEO_BASE_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/video'),
  },
  weapp: {
    srcRoot: 'src',
    copy: {
      include: ['sub-pack-2/roam/static/audio/*.wav'],
      exclude: ['src/static/logo.png'],
    },
    // pnpm g 生成的格式
    // https://vite.icebreaker.top/guide/generate.html
    generate: {
      extensions: {
        js: 'ts',
        wxss: 'scss',
      },
      dirs: {
        component: 'src/components',
        page: 'src/pages',
      },
      // 假如你想让默认生成的组件命名为 HelloWorld/index 而不是 HelloWorld/HelloWorld 可以下列选项
      // filenames: {
      //   component: 'index',
      //   page: 'index',
      // },
    },
  },
  resolve: {
    dedupe: ['three'],
    alias: {
      '@': path.resolve(__dirname, 'src'),
    }
  },
  css: {
    preprocessorOptions: {
      scss: {
        silenceDeprecations: ['legacy-js-api', 'import'],
      },
    },
  },
  build: {
    // The template disables the IDE's ES6 pass; emit syntax its compiler accepts.
    target: 'es2015',
    rollupOptions: {
      output: {
        chunkFileNames(chunk) {
          // Rollup otherwise emits this shared local module at the main package root.
          const renderer = path.resolve(__dirname, 'src/sub-pack-2/three-setup.ts');
          return chunk.moduleIds.includes(renderer)
            ? 'sub-pack-2/chunks/[name].js'
            : '[name].js';
        }
      }
    }
  },
  plugins: [
    glsl(),
    // @ts-ignore
    visualizer({
      filename: 'node_modules/.cache/weapp-bundle-stats.html',
    }),
    // @ts-ignore
    threePlatformAdapter({
      //插件默认会自动在入口 chunk 添加虚拟模块, 但此项目每个 page 都是入口会导致重复添加
      prefixGlobal: {
        manualInject(chunk: any) {
          return chunk.name === 'src/app.ts';
        }
      }
    }),
    // {
    //   name:'123213',
    //   enforce: 'post',
    //   outputOptions(opts){
    //     debugger;
    //   },
    //   generateBundle(o,bundle){
    //     debugger;
    //     console.log(bundle);
    //   }
    // }
    createMpChunkSplitterPlugin({
      subpackages:['sub-pack-2'],
      singleChunkMode:true,
      packageSizeLimit:1.8 * 1024*1024
    }),
  ],
})
