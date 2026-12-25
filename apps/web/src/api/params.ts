/** 生成干净的 query 参数对象：忽略 undefined / null / 空字符串，保留 0 与 false。 */
export function compactParams(
  input: Record<string, string | number | boolean | null | undefined>,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null || value === '') continue;
    result[key] = value;
  }
  return result;
}
