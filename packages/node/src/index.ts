import { spawn } from 'node:child_process'
import type { SpawnOptions } from 'node:child_process'

/**
 * 异步执行外部命令的工具函数
 * 支持捕获标准输出、错误输出和执行状态，适用于需要异步处理命令执行的场景
 *
 * @template {SpawnOptions} T - 命令执行选项类型，继承自 SpawnOptions
 * @param {string} command - 要执行的命令（如 'rollup'、'npm' 等）
 * @param {ReadonlyArray<string>} args - 传递给命令的参数数组（如 ['-c', '--environment=...']）
 * @param {T} [options] - 命令执行选项，继承自 spawn 的配置项
 * @param {boolean} [options.shell] - 是否使用 shell 执行命令，默认在 Windows 上为 true，其他系统为 false
 * @param {NodeJS.StdioOptions} [options.stdio] - 标准输入输出配置，默认忽略 stdin，捕获 stdout 和 stderr
 * @returns {Promise<{
 *   ok: boolean;
 *   code: number | null;
 *   stdout: string;
 *   stderr: string;
 * }>} 包含命令执行结果的 Promise
 * @resolve 当命令成功执行（退出码为 0）时，返回包含执行状态和输出的对象
 * @reject 当命令执行失败（退出码非 0）或发生错误时，抛出包含错误信息的异常
 * @example
 * // 执行 rollup 打包命令
 * try {
 *   const result = await exec('rollup', ['-c', '--environment=TARGET:core'], { cwd: process.cwd() });
 *   console.log('打包输出:', result.stdout);
 * } catch (error) {
 *   console.error('打包失败:', error.message);
 * }
 */
export async function exec<T extends SpawnOptions>(
  command: string,
  args: ReadonlyArray<string>,
  options?: T,
): Promise<{
  ok: boolean
  code: number | null
  stdout: string
  stderr: string
}> {
  return new Promise((resolve, reject) => {
    // 合并默认配置和用户配置，Windows 系统默认使用 shell
    const spawnOptions: SpawnOptions = {
      stdio: [
        'ignore', // 忽略标准输入
        'pipe', // 捕获标准输出
        'pipe', // 捕获标准错误
      ],
      shell: process.platform === 'win32', // Windows 下需要 shell 支持
      ...options,
    }

    // 启动子进程执行命令
    const _process = spawn(command, args, spawnOptions)

    // 存储输出流的缓冲区
    const stderrChunks: Buffer[] = []
    const stdoutChunks: Buffer[] = []

    // 监听标准错误输出
    _process.stderr?.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk)
    })

    // 监听标准输出
    _process.stdout?.on('data', (chunk: Buffer) => {
      stdoutChunks.push(chunk)
    })

    // 监听进程错误（如命令不存在）
    _process.on('error', (error: Error) => {
      reject(new Error(`命令执行失败: ${error.message}`))
    })

    // 监听进程退出事件
    _process.on('exit', (code: number | null) => {
      // 拼接输出内容
      const stderr = Buffer.concat(stderrChunks).toString().trim()
      const stdout = Buffer.concat(stdoutChunks).toString().trim()
      const ok = code === 0

      if (ok) {
        // 成功时返回结果对象
        resolve({ ok, code, stderr, stdout })
      } else {
        // 失败时抛出包含详细信息的错误
        reject(
          new Error(
            `命令执行失败 (退出码: ${code}): ${command} ${args.join(' ')}\n错误信息: ${stderr}`,
          ),
        )
      }
    })
  })
}
