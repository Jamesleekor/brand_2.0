// BRAND_NAME_POLICY_V1_20261214 — 학생 표기: 이름(브랜드명)
// 교사·학급이 누구인지 바로 알아볼 수 있도록 실명을 앞에, 브랜드명을 괄호 안에 씁니다.

/**
 * @example
 *   formatNameWithBrand('이태우', 'Seven')  // "이태우(Seven)"
 *   formatNameWithBrand('이태우', '')       // "이태우"
 *   formatNameWithBrand('', 'Seven')        // "Seven"
 */
export function formatNameWithBrand(
  name?: string | null,
  brandName?: string | null,
  fallback = '학생',
): string {
  const n = (name ?? '').trim();
  const b = (brandName ?? '').trim();
  if (!n) return b || fallback;
  if (!b || b === n) return n;
  return `${n}(${b})`;
}
