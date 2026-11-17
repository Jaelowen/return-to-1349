import { defineConfig } from 'weapp-vite/config';
import threePlatformAdapter from '@minisheep/three-platform-adapter/plugin';
import glsl from 'vite-plugin-glsl';
import { visualizer } from 'rollup-plugin-visualizer';
import * as path from "node:path";
import { readFileSync, readdirSync } from 'node:fs';
import createMpChunkSplitterPlugin from "@minisheep/vite-plugin-mp-chunk-splitter";

export default defineConfig({
  define: {
    __WALK_MODEL_URL__: JSON.stringify(process.env.WALK_MODEL_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audrey-walk-variants.glb'),
    __STREET_MODEL_URL__: JSON.stringify(process.env.STREET_MODEL_URL || 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/backlund-street.glb'),
  },
  weapp: {
    srcRoot: 'src',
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
        //方便开发者工具的 babel 排除 es6 转 es5 的文件
        chunkFileNames: "[name].js"
      }
    }
  },
  plugins: [
    {
      name: 'pack-night-audio',
      buildStart() {
        for (const file of readdirSync(path.resolve(__dirname,'src/static/audio')).filter(f=>f.endsWith('.wav')))
          this.addWatchFile(path.resolve(__dirname,'src/static/audio',file));
      },
      generateBundle() {
        // weapp-vite copies images automatically, but audio needs explicit assets.
        // Native miniprogram audio reads packaged resources directly.
        for (const file of readdirSync(path.resolve(__dirname,'src/static/audio')).filter(f=>f.endsWith('.wav')))
          this.emitFile({type:'asset',fileName:`static/audio/${file}`,source:readFileSync(path.resolve(__dirname,'src/static/audio',file))});
      },
    },
    glsl(),
    // @ts-ignore
    visualizer({
      emitFile: true,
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
