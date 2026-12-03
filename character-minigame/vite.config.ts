import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import threePlatformAdapter from '@minisheep/three-platform-adapter/plugin';
import glsl from 'vite-plugin-glsl';

const COS_ORIGIN = 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com';

const FORBIDDEN_BUNDLE_EXTS = new Set(['.glb', '.mp4', '.mp3']);

function collectFilesRecursive(rootDir: string, currentDir = rootDir): string[] {
  if (!fs.existsSync(currentDir)) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(rootDir, fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function copyGameManifestAndStaticPlugin(): Plugin {
  return {
    name: 'copy-minigame-manifest-and-static',
    generateBundle() {
      const gameJsonPath = path.resolve(__dirname, 'game.json');
      this.emitFile({
        type: 'asset',
        fileName: 'game.json',
        source: fs.readFileSync(gameJsonPath, 'utf-8'),
      });
      const projectConfigPath = path.resolve(__dirname, 'project.config.json');
      const projectConfig = JSON.parse(fs.readFileSync(projectConfigPath, 'utf-8'));
      delete projectConfig.miniprogramRoot;
      delete projectConfig.minigameRoot;
      this.emitFile({
        type: 'asset',
        fileName: 'project.config.json',
        source: `${JSON.stringify(projectConfig, null, 2)}\n`,
      });

      const staticRoot = path.resolve(__dirname, 'static');
      const staticFiles = collectFilesRecursive(staticRoot);
      for (const absPath of staticFiles) {
        const ext = path.extname(absPath).toLowerCase();
        if (FORBIDDEN_BUNDLE_EXTS.has(ext)) {
          throw new Error(`禁止将大型远程媒体文件打入小游戏代码包: ${absPath}`);
        }
        const relPath = path.relative(staticRoot, absPath).split(path.sep).join('/');
        this.emitFile({
          type: 'asset',
          fileName: `static/${relPath}`,
          source: fs.readFileSync(absPath),
        });
      }
    },
  };
}

export default defineConfig({
  publicDir: false,
  define: {
    __WALK_MODEL_URL__: JSON.stringify(process.env.WALK_MODEL_URL || `${COS_ORIGIN}/audrey-walk-variants.glb`),
    __STREET_MODEL_URL__: JSON.stringify(process.env.STREET_MODEL_URL || `${COS_ORIGIN}/backlund-street.glb`),
    __CATHEDRAL_MODEL_URL__: JSON.stringify(process.env.CATHEDRAL_MODEL_URL || `${COS_ORIGIN}/saint-samuel-cathedral.glb`),
    __AUDIO_BASE_URL__: JSON.stringify(process.env.AUDIO_BASE_URL || `${COS_ORIGIN}/audio`),
    __VIDEO_BASE_URL__: JSON.stringify(process.env.VIDEO_BASE_URL || `${COS_ORIGIN}/video`),
  },
  resolve: {
    dedupe: ['three'],
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2015',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/game.ts'),
      output: {
        format: 'cjs',
        inlineDynamicImports: true,
        entryFileNames: 'game.js',
        chunkFileNames: 'chunks/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
  plugins: [
    glsl(),
    threePlatformAdapter() as Plugin,
    copyGameManifestAndStaticPlugin(),
  ],
});
