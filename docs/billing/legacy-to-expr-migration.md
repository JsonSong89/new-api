# 模型计费：旧倍率 → 计费表达式 迁移说明

> 依据当前代码（v1.0.19）：`model/model_pricing_config.go`、`model/model_pricing_conversion.go`、`pkg/billingexpr/`、`relay/helper/price.go`。

## 1. 存储位置（没有新表）

价格仍在 **`options` 表**，每个 key 一行，`value` 是以模型名为 key 的 JSON 对象：

| option key | 含义 | 旧/新 |
|---|---|---|
| `ModelRatio` | 输入倍率 | 旧（按 token） |
| `CompletionRatio` | 输出/输入倍率 | 旧 |
| `CacheRatio` | 缓存读取倍率（缺省 1） | 旧 |
| `CreateCacheRatio` | 缓存创建倍率（缺省 1.25，但不参与转换） | 旧 |
| `ImageRatio` | 图片输入倍率（缺省 1） | 旧 |
| `AudioRatio` / `AudioCompletionRatio` | 音频输入 / 音频输出倍率 | 旧 |
| `ModelPrice` | 按次价格（USD/次） | 旧（按次） |
| `billing_setting.billing_mode` | `{"模型": "tiered_expr"}` 表示启用表达式 | **新** |
| `billing_setting.billing_expr` | `{"模型": "tier(...)"}` | **新** |
| `billing_setting.plugin_billing_expr` | `{"插件key::模型": "表达式"}` 任务插件价格 | **新** |

要点：
- 判断一个模型用的是哪种计费：`billing_mode[模型] == "tiered_expr"` 时用表达式，其他字段在计费时**全部忽略**；否则有 `ModelPrice` 就是按次计费，再否则是按 token 倍率计费。
- 迁移**不会删除**旧字段，把 `billing_mode` 去掉就能切回旧计费。
- 写入接口：`PATCH /api/option/model_pricing`，body 为 `{changes:[{model_name, expected_version, pricing}]}`。`pricing` 里放该模型的**完整**配置（key 同上表，值是单个数字或字符串），`expected_version` 是 `GET /api/option/model_pricing` 返回的 `entries[].version`（对该模型配置 JSON 做 sha256），不一致会报冲突。
- 老程序如果是直接改 `options` 表的 JSON：仍然可行，但会绕过版本检查和校验，改完需要重启或刷新内存配置。**推荐改用 PATCH 接口。**

## 2. 额度公式对照

`QuotaPerUnit` 默认是 500000（即 1 USD = 500000 quota），`G` 为分组倍率。

| 模式 | quota |
|---|---|
| 旧·按 token | `(p + c × CompletionRatio + 各子类×倍率…) × ModelRatio × G`（ModelRatio=1 ≈ $2/1M） |
| 旧·按次 | `ModelPrice × QuotaPerUnit × G` |
| 新·表达式 | `exprOutput / 1e6 × QuotaPerUnit × G` |
| 新·任务 `u("…")` | `exprOutput(USD) × QuotaPerUnit × G` |

`fixed(x)` 内部会乘 1e6，所以按次计费也套用同一条公式。预扣时 `C=0`，输入按估算值，只有 token 计价的部分会乘 `quota_setting.pre_consume_multiplier`；结算时用实际用量重新计算一遍。

## 3. 换算规则（与 `/convert` 一致）

```
base(USD/1M) = ModelRatio × 1_000_000 / QuotaPerUnit
```

- 按次计费：`tier("request", fixed(ModelPrice))`；图片生成模型为 `tier("image", fixed(price)) * image_count`，再追加尺寸/质量倍率。
- 按 token 计费：`tier("base", p*base + c*base*CompletionRatio + …)`
  - `img`：`ImageRatio != 1` 才生成（显式 0 也生成）
  - `cr`：`CacheRatio != 1` 时生成；等于 1 且没有独立的图片项或缓存写入项时省略
  - 缓存写入（名称不区分大小写）：
    - 含 `claude`：生成 `cc = base*CCR` 和 `cc1h = base*CCR*6/3.75`
    - 其他名称且配置了 `CreateCacheRatio`：生成 `cc`，名称含 `gpt` 时再加 `cc12h = base*CCR*2`
    - 未配置时不生成（1.25 的兜底不产生计费项）
  - 音频：`ai = base*AudioRatio`，`ao = ai*AudioCompletionRatio`（缺省为 1，显式 0 保留）。Gemini 使用专用音频单价。如果同时有缓存或图片价格，会拆成音频和文本两个分支，音频分支的普通输入用 `max(len-ai,0)`。
- 必须手动转换的情况：已经是表达式、任务插件/`u()`、视频、名称含 Realtime、OpenRouter Claude 用 cost 反推缓存写入、Gemini/兼容音频单价冲突。

## 4. 表达式要点

- 每个叶子都必须是 `tier("名称", 费用)`；系数单位是 **USD/1M tokens**，`fixed()` 是 USD/次。
- `fixed` 不能和 token 项混在同一个叶子里，也不能乘 token，只能乘 `image_count`。
- 变量：`p c len cr cc cc1h cc12h img img_cr img_o ai ao image_count u("key")`。
- `p`/`c` 是余量：表达式用到的子类会自动从里面扣掉；阶梯条件请用 `len`。
- 请求倍率写在 `|||` 之后，例如 `tier(...) ||| param("service_tier") == "priority" ? 2`。
- 函数：`tier fixed param header has hour minute weekday month day max min abs ceil floor`；可选前缀 `v1:`。

## 5. 老程序迁移步骤

1. 读取：`GET /api/option/model_pricing` 拿到 `entries[]`（含 `configured`、`effective`、`version`）。
2. 转换：对每个旧计费模型调用 `POST /api/option/model_pricing/convert`，body 为 `{model_name, pricing: configured}`，取返回的 `expression`。返回 `unsupported_reason` 的模型跳过，人工处理。
3. 校验：用 `scripts/billing-expr-check.mjs` 比较同一组用量下新旧计费的 quota 差异。
4. 写入：`PATCH`，`pricing = {...configured, "billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": expression}`。
5. 老程序的读取逻辑要改：先看 `billing_mode`，是表达式的模型不要再读 `ModelRatio`/`ModelPrice` 来显示或计费。
