#!/usr/bin/env node
// 计费迁移校验（近似实现，权威结果以 POST /api/option/model_pricing/convert 与后端结算为准）
// 用法：
//   node scripts/billing-expr-check.mjs options.json [usage.json]
// options.json: { "ModelRatio": {...}, "CompletionRatio": {...}, ..., "billing_setting.billing_mode": {...}, "billing_setting.billing_expr": {...} }
//   （可直接用 GET /api/option/model_pricing 返回的 data.options，值是 JSON 字符串也可以）
// usage.json: { p, c, cr, cc, cc1h, cc12h, img, ai, ao, image_count, group_ratio }

import { readFileSync } from 'node:fs'

const QUOTA_PER_UNIT = Number(process.env.QUOTA_PER_UNIT ?? 500000)
const [, , optionsFile, usageFile] = process.argv
if (!optionsFile) {
  console.error('usage: node billing-expr-check.mjs options.json [usage.json]')
  process.exit(1)
}

const raw = JSON.parse(readFileSync(optionsFile, 'utf8'))
const opt = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? JSON.parse(v || '{}') : v ?? {}])
)
const usage = {
  p: 1_000_000, c: 1_000_000, cr: 0, cc: 0, cc1h: 0, cc12h: 0, img: 0, img_cr: 0, img_o: 0,
  ai: 0, ao: 0, image_count: 1, group_ratio: 1,
  ...(usageFile ? JSON.parse(readFileSync(usageFile, 'utf8')) : {}),
}

// ---------- 1. 表达式静态校验 ----------
const VARS = new Set(['p', 'c', 'len', 'cr', 'cc', 'cc1h', 'cc12h', 'img', 'img_cr', 'img_o', 'ai', 'ao', 'image_count'])
const FUNCS = new Set(['tier', 'fixed', 'param', 'header', 'has', 'hour', 'minute', 'weekday', 'month', 'day', 'max', 'min', 'abs', 'ceil', 'floor', 'u'])

function lintExpr(expr) {
  const errors = []
  const body = expr.replace(/^v1:/, '').split('|||')[0]
  const stripped = body.replace(/"(?:[^"\\]|\\.)*"/g, '""')
  if (!/\btier\s*\(/.test(stripped)) errors.push('缺少 tier(...)')
  for (const [, name] of stripped.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    if (!FUNCS.has(name)) errors.push(`未知函数 ${name}()`)
  }
  for (const [, id] of stripped.replace(/\b[A-Za-z_]\w*\s*\(/g, '(').matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
    if (!VARS.has(id) && !['true', 'false', 'and', 'or', 'not'].includes(id)) errors.push(`未知变量 ${id}`)
  }
  // fixed 不能与 token 变量同在一个 tier 叶子里
  for (const [, leaf] of stripped.matchAll(/tier\s*\(\s*""\s*,([^?:]*?)\)\s*(?:[*+]|$|\s|:)/g)) {
    if (/fixed\s*\(/.test(leaf) && /\b(p|c|cr|cc|cc1h|cc12h|img|img_o|ai|ao|len)\b/.test(leaf)) {
      errors.push('fixed() 不能和 token 项混用')
    }
  }
  let depth = 0
  for (const ch of stripped) { if (ch === '(') depth++; if (ch === ')') depth--; if (depth < 0) break }
  if (depth !== 0) errors.push('括号不匹配')
  return [...new Set(errors)]
}

// ---------- 2. 表达式求值（仅支持算术/三元/内置数学函数，不支持 param/header） ----------
function evalExpr(expr, u) {
  const [main, ...rules] = expr.replace(/^v1:/, '').split('|||')
  const used = new Set([...main.matchAll(/\b(cr|cc|cc1h|cc12h|img|ai)\b/g)].map((m) => m[1]))
  const usedOut = new Set([...main.matchAll(/\b(img_o|ao)\b/g)].map((m) => m[1]))
  const len = u.p
  // OpenAI 口径：p 含子类，用到的子类从 p/c 扣除
  const p = Math.max(u.p - [...used].reduce((s, k) => s + (u[k] ?? 0), 0), 0)
  const c = Math.max(u.c - [...usedOut].reduce((s, k) => s + (u[k] ?? 0), 0), 0)
  const env = { ...u, p, c, len,
    tier: (_n, v) => v, fixed: (x) => x * 1_000_000,
    max: Math.max, min: Math.min, abs: Math.abs, ceil: Math.ceil, floor: Math.floor }
  const js = main.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||')
  if (/\b(param|header|has|hour|minute|weekday|month|day|u)\s*\(/.test(js)) return null
  let value = Function(...Object.keys(env), `return (${js})`)(...Object.values(env))
  if (rules.length) console.log('  (注意：||| 请求倍率未计入)')
  return value
}

// ---------- 3. 旧计费 quota ----------
function legacyQuota(name, u) {
  const g = u.group_ratio
  if (opt.ModelPrice?.[name] !== undefined) return opt.ModelPrice[name] * QUOTA_PER_UNIT * g * (u.image_count || 1)
  const r = opt.ModelRatio?.[name]
  if (r === undefined) return null
  const cr = opt.CacheRatio?.[name] ?? 1
  const ccr = opt.CreateCacheRatio?.[name] ?? 1.25
  const comp = opt.CompletionRatio?.[name] ?? 1
  const textIn = u.p - u.cr - u.cc - u.cc1h - u.cc12h
  const tokens = textIn + u.cr * cr + (u.cc + u.cc1h + u.cc12h) * ccr + u.c * comp
  return tokens * r * g
}

// ---------- 4. 旧→新 近似转换（对照 /convert 结果用） ----------
function convertLegacy(name) {
  const price = opt.ModelPrice?.[name]
  if (price !== undefined) return `tier("request", fixed(${price}))`
  const r = opt.ModelRatio?.[name]
  if (r === undefined) return null
  const n = (x) => +x.toPrecision(12)
  const base = (r * 1_000_000) / QUOTA_PER_UNIT
  const terms = [`p * ${n(base)}`, `c * ${n(base * (opt.CompletionRatio?.[name] ?? 1))}`]
  const imgR = opt.ImageRatio?.[name]
  const crR = opt.CacheRatio?.[name]
  const ccR = opt.CreateCacheRatio?.[name]
  const lower = name.toLowerCase()
  const cacheWrite = lower.includes('claude') || ccR !== undefined
  if (imgR !== undefined && imgR !== 1) terms.push(`img * ${n(base * imgR)}`)
  if (crR !== undefined && (crR !== 1 || cacheWrite || (imgR !== undefined && imgR !== 1))) terms.push(`cr * ${n(base * crR)}`)
  if (lower.includes('claude')) {
    const v = ccR ?? 1.25
    terms.push(`cc * ${n(base * v)}`, `cc1h * ${n((base * v * 6) / 3.75)}`)
  } else if (ccR !== undefined) {
    terms.push(`cc * ${n(base * ccR)}`)
    if (lower.includes('gpt')) terms.push(`cc12h * ${n(base * ccR * 2)}`)
  }
  return `tier("base", ${terms.join(' + ')})`
}

// ---------- 运行 ----------
const names = new Set([...Object.keys(opt.ModelRatio ?? {}), ...Object.keys(opt.ModelPrice ?? {}), ...Object.keys(opt['billing_setting.billing_expr'] ?? {})])
let bad = 0
for (const name of [...names].sort()) {
  const isExpr = opt['billing_setting.billing_mode']?.[name] === 'tiered_expr'
  const expr = isExpr ? opt['billing_setting.billing_expr']?.[name] : convertLegacy(name)
  if (!expr) continue
  const errs = lintExpr(expr)
  const exprOut = errs.length ? null : evalExpr(expr, usage)
  const newQuota = exprOut == null ? null : (exprOut / 1_000_000) * QUOTA_PER_UNIT * usage.group_ratio
  const oldQuota = legacyQuota(name, usage)
  const diff = newQuota != null && oldQuota ? ((newQuota - oldQuota) / oldQuota) * 100 : null
  const flag = errs.length || (diff != null && Math.abs(diff) > 0.01) ? '⚠' : '✓'
  if (flag === '⚠') bad++
  console.log(`${flag} ${name} [${isExpr ? '表达式' : '旧→转换预览'}]`)
  console.log(`  expr : ${expr}`)
  if (errs.length) console.log(`  错误 : ${errs.join('; ')}`)
  console.log(`  quota: 旧=${oldQuota ?? '-'} 新=${newQuota ?? '-'}${diff != null ? ` 差异=${diff.toFixed(4)}%` : ''}`)
}
console.log(`\n共 ${names.size} 个模型，${bad} 个需关注`)
process.exit(bad ? 2 : 0)
