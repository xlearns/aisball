import madge from 'madge'

import madge from 'madge'
import path from 'node:path'

/**
 * 分析目标包之间的依赖关系，生成依赖图
 * @param {string[]} targets 需要分析的包名列表（如 ['core', 'is']）
 * @returns {Promise<Record<string, string[]>>} 依赖图对象，格式 { 包名: [依赖的包名列表] }
 */
export async function analyzeDependencies(targets) {
  try {
    // 1. 生成依赖关系图（仅分析ts文件，排除测试目录和node_modules外的npm包）
    const dependencyGraph = await madge('./packages/', {
      includeNpm: true, // 包含npm依赖（这里主要用于识别@aisball/*包）
      excludeRegExp: [/__tests__/], // 排除测试目录
      fileExtensions: ['ts'], // 只处理ts文件
    })

    // 2. 检测循环依赖并警告（非阻塞，但提示潜在问题）
    const circularDeps = dependencyGraph.circular()
    if (circularDeps.length > 0) {
      console.warn('[依赖分析警告] 存在循环依赖:', circularDeps)
    }

    // 3. 提取原始依赖图数据
    const rawDepGraph = dependencyGraph.obj()
    const dependencyMap = {} // 最终的依赖图结果

    // 4. 工具函数：从文件路径中提取包名（如从"packages/core/src/index.ts"中提取"core"）
    const getPackageName = filePath => {
      // 解析路径为标准化格式（处理跨系统路径分隔符）
      const normalizedPath = path.normalize(filePath)
      // 匹配packages目录下的直接子目录（即包名）
      const match = normalizedPath.match(/packages[\\/]([^\\/]+)/)
      return match ? match[1] : null
    }

    // 5. 工具函数：从依赖路径中提取@aisball/*包名（如从"@aisball/core/dist/..."提取"core"）
    const getAisballPackage = depPath => {
      // 正则匹配@aisball/后的包名（支持node_modules路径或直接引用）
      const match = depPath.match(/@aisball[\\/]([^\\/]+)/)
      return match ? match[1] : null
    }

    // 6. 处理原始依赖图，生成目标包的依赖关系
    for (const [filePath, deps] of Object.entries(rawDepGraph)) {
      // 提取当前文件所属的包名（如"core"）
      const currentPackage = getPackageName(filePath)

      // 跳过非目标包的文件，或路径解析失败的情况
      if (!currentPackage || !targets.includes(currentPackage)) {
        continue
      }

      // 初始化当前包的依赖数组（去重）
      const uniqueDeps = new Set()

      // 处理当前文件的所有依赖
      deps.forEach(depPath => {
        // 提取依赖对应的@aisball包名（如依赖"@aisball/core"则提取"core"）
        const depPackage = getAisballPackage(depPath)

        // 只保留目标包列表中的依赖，且排除自身依赖
        if (
          depPackage &&
          targets.includes(depPackage) &&
          depPackage !== currentPackage
        ) {
          uniqueDeps.add(depPackage)
        }
      })

      // 存入依赖图（转为数组）
      dependencyMap[currentPackage] = Array.from(uniqueDeps)
    }

    // 7. 确保所有目标包都在结果中（即使无依赖）
    targets.forEach(pkg => {
      if (!dependencyMap[pkg]) {
        dependencyMap[pkg] = []
      }
    })

    return dependencyMap
  } catch (error) {
    console.error('[依赖分析失败]', error.message)
    throw error // 抛出错误，让调用方处理
  }
}

/**
 * 根据依赖关系生成构建顺序（拓扑排序）
 * @param {Object} dependencies 依赖关系对象，格式：{ 包名: [依赖的包名数组] }
 * @returns {string[]} 按执行顺序排列的包名数组
 */
export function generateBuildOrder(dependencies) {
  // 1. 收集所有涉及的包（包括作为依赖但不在键中的包，如core）
  const allPackages = new Set()
  // 收集依赖对象的键（被依赖的包）
  Object.keys(dependencies).forEach(pkg => allPackages.add(pkg))
  // 收集所有依赖项（依赖的包）
  Object.values(dependencies).forEach(deps => {
    deps.forEach(dep => allPackages.add(dep))
  })

  // 2. 构建邻接表（记录每个包被哪些包依赖，用于后续更新入度）
  const adjacencyList = {}
  // 初始化邻接表
  allPackages.forEach(pkg => {
    adjacencyList[pkg] = []
  })
  // 填充邻接表：若A依赖B，则B的后续依赖包括A
  Object.entries(dependencies).forEach(([pkg, deps]) => {
    deps.forEach(dep => {
      adjacencyList[dep].push(pkg)
    })
  })

  // 3. 计算每个包的入度（依赖的包的数量，入度为0表示可优先构建）
  const inDegree = {}
  allPackages.forEach(pkg => {
    // 入度 = 该包直接依赖的包的数量
    inDegree[pkg] = dependencies[pkg]?.length || 0
  })

  // 4. 拓扑排序（Kahn算法）
  const queue = []
  const buildOrder = []

  // 先将入度为0的包加入队列（无依赖，可优先构建）
  allPackages.forEach(pkg => {
    if (inDegree[pkg] === 0) {
      queue.push(pkg)
    }
  })

  // 处理队列中的包，逐步减少后续包的入度
  while (queue.length > 0) {
    const current = queue.shift() // 取出当前可构建的包
    buildOrder.push(current) // 加入构建顺序

    // 处理依赖当前包的后续包（减少它们的入度）
    adjacencyList[current].forEach(nextPkg => {
      inDegree[nextPkg]--
      // 若入度变为0，加入队列等待构建
      if (inDegree[nextPkg] === 0) {
        queue.push(nextPkg)
      }
    })
  }

  // 检查是否有循环依赖（若最终顺序长度不等于总包数，说明有循环依赖）
  if (buildOrder.length !== allPackages.size) {
    throw new Error('存在循环依赖，无法生成构建顺序')
  }

  return buildOrder
}
