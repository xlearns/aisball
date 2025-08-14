import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

// 基础插件
import commonJS from '@rollup/plugin-commonjs'
import json from '@rollup/plugin-json'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import esbuild from 'rollup-plugin-esbuild'
import alias from '@rollup/plugin-alias'

// 环境变量检查
if (!process.env.TARGET) {
  throw new Error('必须通过 --environment TARGET:包名 指定要构建的包')
}

// 路径处理
const require = createRequire(import.meta.url)
const __dirname = fileURLToPath(new URL('.', import.meta.url))
const packagesDir = path.resolve(__dirname, 'packages')
const packageDir = path.resolve(packagesDir, process.env.TARGET)
const resolve = p => path.resolve(packageDir, p)
const pkg = require(resolve('package.json'))
const name = pkg.name.split('/').pop() || path.basename(packageDir)

// 输出格式配置
const outputFormats = {
  esm: {
    file: resolve(`dist/${name}.esm.js`),
    format: 'es',
  },
  cjs: {
    file: resolve(`dist/${name}.cjs.js`),
    format: 'cjs',
  },
}

// 解析要构建的格式
const inlineFormats = process.env.FORMATS?.split(',') || []
const packageFormats = inlineFormats.length
  ? inlineFormats.filter(f => outputFormats[f])
  : ['esm', 'cjs'] // 默认构建格式

// 创建基础配置
function createConfig(format) {
  const output = outputFormats[format]
  if (!output) {
    console.error(`不支持的格式: ${format}`)
    process.exit(1)
  }

  return {
    input: resolve('src/index.ts'), // 固定入口文件
    external: [
      // 外部化所有依赖
      ...Object.keys(pkg.dependencies || {}),
      ...Object.keys(pkg.peerDependencies || {}),
    ],
    watch: {
      clearScreen: false,
      cache: false,
    },
    plugins: [
      // 路径别名
      alias({
        entries: [{ find: '@', replacement: path.resolve(packageDir, 'src') }],
      }),
      // JSON 支持
      json(),
      // 解析 Node 模块
      nodeResolve(),
      // CommonJS 转换
      commonJS(),
      // TypeScript 编译
      esbuild({
        tsconfig: path.resolve(__dirname, 'tsconfig.json'),
        target: 'es2020',
        define: {
          __VERSION__: `"${pkg.version}"`,
          __DEV__: String(process.env.NODE_ENV !== 'production'),
        },
      }),
    ],
    output: {
      ...output,
      sourcemap: !!process.env.SOURCE_MAP,
      exports: 'named',
    },
    onwarn: (msg, warn) => {
      // 忽略循环依赖警告
      if (msg.code !== 'CIRCULAR_DEPENDENCY') {
        warn(msg)
      }
    },
  }
}

// 生成所有配置
const configs = packageFormats.map(format => createConfig(format))

// 生产环境添加压缩版本
if (process.env.NODE_ENV === 'production') {
  packageFormats.forEach(format => {
    const prodConfig = createConfig(format)
    prodConfig.output.file = prodConfig.output.file.replace('.js', '.prod.js')
    configs.push(prodConfig)
  })
}

export default configs
