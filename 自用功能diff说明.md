# 自用功能修改说明

## 渠道管理

- 查看渠道秘钥取消 Passkey 二次认证，保留管理员根权限校验。
  - 修改文件：`router/channel-router.go`、`controller/channel.go`
- 渠道测试默认使用 SSE 流式请求，测试提示词改为查询 Vite 最新版本（无需联网、不要过多思考、根据已有知识库，直接返回版本号）。
- 渠道测试校验上游响应中包含类似 `6.1` 或 `6.1.2` 的版本号，并在前端展示上游返回内容。
- SSE 测试结果聚合 `choices[0].delta.content`，仅展示拼接后的模型回复，不展示原始 chunk 数据。
- 自动渠道测试统一使用 SSE 流式请求。
- 操作列中快速测试移入下拉菜单，手动选择模型测试保留在外层入口。
  - 修改文件：`controller/channel-test.go`、`controller/channel-test_response_test.go`
  - 修改文件：`web/src/features/channels/components/data-table-row-actions.tsx`
  - 修改文件：`web/src/features/channels/components/dialogs/channel-test-dialog.tsx`
  - 修改文件：`web/src/features/channels/lib/channel-actions.ts`、`web/src/features/channels/types.ts`

## 构建镜像

- `ghcr.io/jsonsong89/new-api:{version}`（tag 推送后由 GitHub Actions 构建）
- 历史镜像：`registry.cn-shanghai.aliyuncs.com/jsonsong-pub/new-api:{version}`


## 使用日志

- `/usage-logs/common` 管理员视图增加操作列。
- 消耗日志费用列按金额档位着色（$0.001 / $0.005 / $0.01 / $0.05 / $0.1 / $0.5，金额越高颜色越深）。
- 消耗日志和错误日志支持按当前状态启用/禁用关联渠道、修改渠道优先级，并在渠道 ID 后显示当前优先级。
  - 修改文件：`web/src/features/usage-logs/components/columns/common-logs-columns.tsx`

## v1.0.2

- 渠道复制弹窗支持可选的新渠道名称、新渠道地址和新渠道秘钥；填写新名称时不再追加名称后缀。
- 使用日志移动端卡片补充渠道操作入口，支持启用/禁用渠道和修改优先级。
- 渠道测试自动选择更匹配的请求规范：Anthropic 渠道使用 `/v1/messages`，OpenAI 渠道的 GPT-5.x 模型使用 `/v1/responses`，其他 OpenAI 模型继续使用 `/v1/chat/completions`。
- 渠道测试成功结果也支持打开详情查看上游返回内容。

## 官方代码同步检查（2026-07-28）

- 已适配官方 `relaykit` 协议层重构，渠道测试仍使用查询 Vite 最新版本的自定义提示词及版本号校验。
- Anthropic、OpenAI Chat Completions、OpenAI Responses 的流式和非流式返回内容均可正确聚合展示。
- 渠道测试详情继续展示脱敏后的请求地址、请求头、请求体、响应状态、响应头和完整响应体。
- 渠道复制的自定义名称、地址和秘钥功能保持生效。
- PC 与移动端使用日志中的渠道启用/禁用及优先级操作入口保持生效。
- 查看渠道秘钥继续仅保留 Root 权限校验，不要求 Passkey 二次认证。

## v1.0.3

- 合并官方最新代码并适配 `relaykit` 协议层重构，保留全部自用功能修改。

## v1.0.4

- 公共日志页面默认结束时间调整为当天 `23:59:59`；当前时间达到 23 点后，默认结束时间调整为次日 `23:59:59`。

## v1.0.5

- 修复 OpenAI Responses 和 Codex 渠道测试仍发送默认 `hi` 的问题，统一改为询问 Vite 最新版本的自定义测试提示词。

## v1.0.6

- 上一版已使用的版本号，本次同步发布跳过。

## v1.0.7

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 适配官方 Claude/Gemini 原生测试请求格式，测试提示词仍使用 Vite 版本询问。
- 渠道测试失败/成功详情统一按固定字段顺序展示；非 200 响应也会带回脱敏后的请求与响应详情。
- 使用日志渠道操作中的优先级图标调整为排序图标。

## v1.0.8

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 渠道测试详情诊断信息增强。
- 使用日志中的渠道 ID 可点击跳转到渠道列表并按该 ID 筛选。

## v1.0.9

- 移除官方 Docker Hub / 多平台 Release / Electron / GitCode 构建流程。
- 推送版本 tag 后由 GitHub Actions 构建并推送 Docker 镜像到 `ghcr.io/jsonsong89/new-api`。
- 修复使用日志错误详情弹窗打开后立即关闭的问题。
- 修复使用日志渠道优先级修改弹窗回显始终为 0 的问题。

## v1.0.10

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 同步官方 vLLM `thinking_token_budget`、Ollama Claude/Responses 透传、GLM `/v1/responses`、额度计算弃用 int32 以及 Bun 1.4.0。

## v1.0.11

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 同步官方插件渠道、表达式计费、Passkey 多域名、用量日志改版等更新。
- 自动渠道测试接入官方并发 worker，仍使用 SSE 与 Vite 版本校验。

## v1.0.12

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 查看渠道密钥继续仅校验 Root 权限，不再要求 Passkey/2FA。
- 渠道测试弹窗不再自动聚焦端点类型。
- Vite 版本测试的 max tokens 调整为 1024。

## v1.0.13

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 查看渠道密钥继续仅校验 Root 权限，不再要求 Passkey/2FA。

## v1.0.14

- 合并官方最新代码，保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 查看渠道密钥继续仅校验 Root 权限，不再要求 Passkey/2FA。

## v1.0.15

- 合并官方最新代码（至 `#8009` / `v1.0.0-rc.47`），保留渠道测试 Vite 版本校验、测试详情展示、渠道复制与使用日志渠道操作等自用功能。
- 查看渠道密钥继续仅校验 Root 权限，不再要求 Passkey/2FA。
- 继续移除官方 Docker Hub / Electron / 多平台 Release 工作流。
- 同步官方 OpenAI 12h prompt cache 计费、任务插件原生路由、relaykit 工具调用保留、Bun 1.4.4 等更新。

## v1.0.16

- 合并官方最新代码（至 `#8218` / `v1.0.0-rc.48`），保留渠道测试 Vite 版本校验、测试详情展示、渠道复制、使用日志渠道操作与费用档位着色等自用功能。
- 查看渠道密钥继续仅校验 Root 权限，不再要求 Passkey/2FA。
- 同步官方 Redis 鉴权缓存完整性、用户/令牌缓存跨槽修复、定价变更预览、Gemini Omni / Kling 任务插件、Vertex v1beta1 开关以及 HTTP/2 健康检查等更新。

## v1.0.17

- 修复合并官方代码后渠道测试响应聚合仍调用已移除的 `gjson`，导致 Docker 镜像 `go build` 失败。改为使用官方 `ojson`。

## v1.0.18

- 合并官方最新代码（至 `#8550` / `v1.0.0-rc.52`），保留渠道测试 Vite 版本校验、测试详情展示、渠道复制、使用日志渠道操作与费用档位着色等自用功能。
- 查看渠道密钥继续仅校验 Root 权限，不再要求 Passkey/2FA。
- 继续移除官方 Docker Hub / Electron / 多平台 Release 工作流。
- 同步官方 Claude 输出后不再换渠道重试、Redis 限流 499、Gemini 流式 `finish_reason`、插件渠道路由开关、OpenAI Responses 转 Anthropic Messages、以及 `pluginkit` 拆分等更新。
- 官方新增的 OpenAI Chat 兼容性测试改为断言 Vite 测试提示词与 `max tokens 1024`。

## v1.0.19

- 合并官方最新代码（至 `#8558`），自定义页脚 HTML 改走消毒渲染。
- 模型定价页交互优化：上游价格同步页签自动选中并加载官方倍率预设；切换页签不再清空同步数据。
- 转换为计费表达式弹窗新增「应用并保存」；预览区计费表达式支持一键复制。
- 模型价格列表新增「全部 / 旧计费方式 / 计费表达式」筛选，并支持批量转换为计费表达式并保存。
