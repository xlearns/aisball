import fs from 'node:fs'
import path from 'node:path'
import pico from 'picocolors'
import { exec } from '@aisball/node'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'

const { values, positionals: targets } = parseArgs({
  allowPositionals: true,
  options: {
    formats: {
      type: 'string',
      short: 'f',
    },
    withTypes: {
      type: 'boolean',
      short: 't',
    },
    devOnly: {
      type: 'boolean',
      short: 'd',
    },
  },
})

const { formats, withTypes: buildTypes, devOnly } = values

const allTargets = fs
  .readdirSync('packages')
  .filter(dir => fs.existsSync(path.join('packages', dir, 'package.json')))

const resolvedTargets = targets.length
  ? targets.filter(t => allTargets.includes(t)) // 过滤存在的目标
  : allTargets

// 4. 启动构建流程
run().catch(console.error)

// 核心构建流程：并行构建所有目标
async function run() {
  await runParallel(cpus().length, resolvedTargets, build) // 按CPU核心数限制并行数

  if (buildTypes) {
    await exec(
      'pnpm',
      [
        'run',
        'build-dts',
        ...(targets.length
          ? ['--environment', `TARGETS:${resolvedTargets.join(',')}`]
          : []),
      ],
      {
        stdio: 'inherit',
      },
    )
  }
  console.log(pico.green('✅ 所有目标构建完成'))
}

// 并行执行函数（控制并发数）
async function runParallel(maxConcurrency, items, fn) {
  const promises = []
  const executing = []
  for (const item of items) {
    const p = fn(item) // 执行单个目标构建
    promises.push(p)
    // 控制并发：达到最大并发数时等待任一完成
    if (maxConcurrency <= items.length) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1))
      executing.push(e)
      if (executing.length >= maxConcurrency) await Promise.race(executing)
    }
  }
  return Promise.all(promises) // 等待所有构建完成
}

// 单个目标的构建逻辑
async function build(target) {
  const pkgDir = path.resolve(`packages/${target}`) // 目标包目录
  const pkg = JSON.parse(fs.readFileSync(`${pkgDir}/package.json`, 'utf-8'))
  const distDir = path.join(pkgDir, 'dist') // 输出目录

  // 清理旧产物（避免残留文件）
  if (fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true })
  }

  console.log(pico.blue(`🚀 开始构建: ${target}`))

  const env =
    (pkg.buildOptions && pkg.buildOptions.env) ||
    (devOnly ? 'development' : 'production')

  await exec(
    'rollup',
    [
      '-c',
      '--environment',
      [
        `NODE_ENV:${env}`,
        `TARGET:${target}`,
        formats ? `FORMATS:${formats}` : ``,
      ]
        .filter(Boolean)
        .join(','),
    ],
    { stdio: 'inherit' },
  )

  console.log(pico.green(`✅ 完成构建: ${target}`))
}
