/**
 * 获取单个 DOM 元素
 * @param {string} selector - CSS 选择器字符串（如 '#app'、'.container'）
 * @param {ParentNode} [parent=document] - 父级节点（默认值为 document），必须是有效的 DOM 节点
 * @returns {Element | null} 匹配的 DOM 元素，若未找到则返回 null
 * @example
 * // 获取 id 为 "app" 的元素
 * const app = $('#app');
 *
 * @example
 * // 在 .list 内部获取第一个 li
 * const firstItem = $('li', $('.list'));
 */
export const $ = (
  selector: string,
  parent: ParentNode = document,
): Element | null => {
  // 参数类型校验
  if (typeof selector !== 'string') {
    throw new TypeError('选择器必须是字符串类型')
  }
  if (!(parent instanceof Node)) {
    throw new TypeError('父级节点必须是有效的 DOM 节点')
  }

  const el = parent.querySelector(selector)
  return el instanceof Element ? el : null
}

/**
 * 获取 DOM 元素集合并转为数组
 * @param {string} selector - CSS 选择器字符串（如 'div'、'.item'）
 * @param {ParentNode} [parent=document] - 父级节点（默认值为 document），必须是有效的 DOM 节点
 * @returns {Element[]} 匹配的 DOM 元素数组，若未找到则返回空数组
 * @example
 * // 获取所有 class 为 "item" 的元素
 * const items = $$('.item');
 *
 * @example
 * // 在 #list 内部获取所有 li 并遍历
 * $$('li', $('#list')).forEach(li => {
 *   console.log(li.textContent);
 * });
 */
export const $$ = (
  selector: string,
  parent: ParentNode = document,
): Element[] => {
  // 参数类型校验
  if (typeof selector !== 'string') {
    throw new TypeError('选择器必须是字符串类型')
  }
  if (!(parent instanceof Node)) {
    throw new TypeError('父级节点必须是有效的 DOM 节点')
  }

  const els = parent.querySelectorAll(selector)
  return Array.from(els).filter(el => el instanceof Element)
}
