// 识别帖子、手动录入、卡片和地图共用相同的基准租金与费用规则。
export function normalizeRentText(value) {
  return String(value ?? '').trim().replace(/\b(\d{1,2}),(?=\d{3}(?!\d))/g, '$1');
}

const feeWord = '(管理费|物业费?|网费|网络费|宽带费?|服务费|卫生费)';
const feeAmount = '(\\d{1,4}(?:\\.\\d+)?)';
const feeToken = new RegExp(
  feeWord + '\\s*[:：+]?\\s*' + feeAmount + '(?![\\d.])|' +
  '(?<![\\d.])' + feeAmount + '\\s*元?\\s*(?:/月)?\\s*' + feeWord, 'g'
);

export function monthlyFees(text, base) {
  const charges = new Map();
  for (const m of text.matchAll(feeToken)) {
    const word = m[1] || m[4];
    const key = /^物业/.test(word) ? '管理费' : /^(宽带|网络)/.test(word) ? '网费' : word;
    const amount = Number(m[2] || m[3]);
    if (amount > 0 && amount < base && !charges.has(key)) charges.set(key, amount);
  }
  return charges;
}

function readRent(raw) {
  const text = normalizeRentText(raw);
  const m = text.match(/^(?:(?:月租|租金|房租)\s*[:：]?\s*)?[¥￥]?\s*(\d+(?:\.\d+)?)\s*([kK千]?)(?:\s*[-~～–至到]\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*([kK千]?))?/);
  if (!m) return null;
  // 对 2.5–3k 补齐单位，不把 3.5k–4000 中的 4000 再乘一千。
  const yuan = (n, unit, other) => Math.round(Number(n) * (unit || (other && Number(n) < 100) ? 1000 : 1));
  const a = yuan(m[1], m[2], m[4]);
  const b = m[3] ? yuan(m[3], m[4], m[2]) : a;
  const base = Math.min(a, b);
  if (base < 300 || !Number.isFinite(Math.max(a, b))) return null;
  // 先移除整个租金或区间，避免“3400 管理费150”将 3400 识别成管理费。
  const fees = monthlyFees(text.slice(m[0].length), base);
  const extra = [...fees.values()].reduce((sum, fee) => sum + fee, 0);
  return { base, extra, max: Math.max(a, b) };
}

export function parseRentNumber(raw) {
  return readRent(raw)?.base ?? null;
}

export function parseRentTotal(raw) {
  const rent = readRent(raw);
  if (!rent) return null;
  const { base, extra } = rent;
  return { base, extra, total: base + extra };
}

export function rentBounds(raw) {
  const rent = readRent(raw);
  return rent ? [rent.base + rent.extra, rent.max + rent.extra] : null;
}

export function formatK(n) {
  return n >= 1000 ? `${Math.round(n / 10) / 100}k` : String(Math.round(n));
}

export function rentRangeOf(items = []) {
  let min = Infinity;
  let max = -Infinity;
  for (const it of items) {
    const b = rentBounds(it?.price);
    if (!b) continue;
    min = Math.min(min, b[0]);
    max = Math.max(max, b[1]);
  }
  return Number.isFinite(min) ? [min, max] : null;
}

export function compactRentText(range) {
  if (!range) return '';
  const [a, b] = range;
  if (a === b) return `¥${formatK(a)}`;
  if (a >= 1000 && b >= 1000) return `¥${formatK(a).replace('k', '')}–${formatK(b)}`;
  return `¥${formatK(a)}–${formatK(b)}`;
}
