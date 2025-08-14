import fs from 'fs'
import ejs from 'ejs'
import path from 'path'
import { execSync } from 'child_process'
import { capitalizeFirstLetter } from '@aisball/core'

// 获取命令行参数中的模块名称
const packageName = process.argv[2]

// 验证模块名称是否提供
if (!packageName) {
  console.error('❌ 请提供模块名称，用法: npm run create 模块名称')
  process.exit(1)
}

// 验证模块名称格式
if (!/^[a-z0-9-]+$/.test(packageName)) {
  console.error('❌ 模块名称只能包含小写字母、数字和连字符(-)')
  process.exit(1)
}

// 定义路径
const rootDir = process.cwd()
const packagesDir = path.join(rootDir, 'packages')
const targetDir = path.join(packagesDir, packageName)
const srcDir = path.join(targetDir, 'src')
const indexTsPath = path.join(srcDir, 'index.ts')
const templatesDir = path.join(rootDir, 'scripts', 'templates')

const templateVars = {
  packageName,
  capitalizedName: capitalizeFirstLetter(packageName),
}

// 检查目录是否已存在
if (fs.existsSync(targetDir)) {
  console.error(`❌ 模块 ${packageName} 已存在于 ${targetDir}`)
  process.exit(1)
}

try {
  // 创建目录结构
  fs.mkdirSync(srcDir, { recursive: true })
  console.log(`✅ 创建目录: ${targetDir}`)
  console.log(`✅ 创建目录: ${srcDir}`)

  // 生成 index.ts 文件
  fs.writeFileSync(indexTsPath, '', 'utf8')
  console.log(`✅ 创建文件: ${indexTsPath}`)

  // 生成 package.json
  const packageJsonTemplate = path.join(templatesDir, 'package.json.ejs')
  const packageJsonContent = ejs.render(
    fs.readFileSync(packageJsonTemplate, 'utf8'),
    templateVars,
  )
  const packageJsonPath = path.join(targetDir, 'package.json')
  fs.writeFileSync(packageJsonPath, packageJsonContent, 'utf8')
  console.log(`✅ 创建文件: ${packageJsonPath}`)

  // 生成 index.js
  const indexJsTemplate = path.join(templatesDir, 'index.js.ejs')
  const indexJsContent = ejs.render(
    fs.readFileSync(indexJsTemplate, 'utf8'),
    templateVars,
  )
  const indexJsPath = path.join(targetDir, 'index.js')
  fs.writeFileSync(indexJsPath, indexJsContent, 'utf8')
  console.log(`✅ 创建文件: ${indexJsPath}`)

  // 执行pnpm add命令
  console.log(`🔧 正在添加 @aisball/${packageName} 到项目...`)
  execSync(`pnpm add '@aisball/${packageName}@workspace:*'`, {
    cwd: rootDir,
    stdio: 'inherit',
  })

  console.log(`🎉 模块 ${packageName} 创建成功！`)
  console.log(`📦 路径: ${targetDir}`)
} catch (error) {
  console.error(`❌ 操作失败: ${error.message}`)

  // 尝试清理已创建的文件
  if (fs.existsSync(targetDir)) {
    try {
      fs.rmSync(targetDir, { recursive: true, force: true })
      console.log(`🔧 已清理不完整的模块目录`)
    } catch (cleanupError) {
      console.warn(`⚠️ 清理临时文件失败: ${cleanupError.message}`)
    }
  }

  process.exit(1)
}
