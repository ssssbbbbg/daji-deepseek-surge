# Daji Xcode ↔ WorkBuddy DeepSeek V4.1 · Surge 模块

把写死 `api.deepseek.com` 与 `deepseek-flash` 的客户端（Daji Xcode 等 iOS App），通过 Surge 重定向到 WorkBuddy 的 OpenAI 兼容网关，并把模型名改写为网关白名单内的 `deepseek-v4.1-flash`。

## 问题是什么

Daji Xcode 的请求（实测抓包）：

```
POST https://api.deepseek.com/v1/chat/completions
Authorization: Bearer <key>
{"model":"deepseek-flash","thinking":{"type":"disabled"},"stream":true,"max_tokens":8192,"tool_choice":"auto",...}
```

两个写死点无法在 App 内修改：

1. **域名** `api.deepseek.com` —— 直连超时（出口不可达）。
2. **模型名** `deepseek-flash` —— WorkBuddy 网关白名单里没有这个 ID，直接返回 400：

```
API Key「未命名」的模型限制不允許 deepseek-flash。
該 Key 目前允許：deepseek-v4-pro、deepseek-v4.1-flash、... step-5。
```

所以必须在链路上做两件事：**接管域名** + **改写模型名**。

## 网关与可用模型

- 网关：`https://3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club`
- 协议：OpenAI 兼容（`/v1/chat/completions`、`/v1/models`、SSE 流式、`tool_calls`）
- 目标模型：`deepseek-v4.1-flash`（1M 上下文，128K 输出，推理模型，支持视觉与工具调用）

模型列表可直接查：

```bash
curl -sS -H "Authorization: Bearer $KEY" \
  "https://3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club/v1/models"
```

## 安装方式

### 方式 A：图形化安装（推荐）

1. 浏览器打开 `modules/DajiDeepSeek.sgmodule` 的 raw 地址，Surge 会提示导入。
2. 或在 Surge → 模块 → 从 URL 安装，填入：

```
https://raw.githubusercontent.com/ssssbbbbg/daji-deepseek-surge/main/modules/DajiDeepSeek.sgmodule
```

### 方式 B：手动安装

把 `.sgmodule` 文件下载到 iOS 本地，用「文件」App 打开选择 Surge。

### 必须完成的 MITM 前置

`.sgmodule` 里已经写了 `[MITM] hostname = api.deepseek.com`，但**证书需要你手动装**：

1. Surge → 设置 → MITM → 生成/安装证书 → 安装描述文件
2. iOS 设置 → 通用 → 关于本机 → 证书信任设置 → 打开 Surge 证书的信任
3. Surge → 设置 → MITM → MITM 开关打开
4. 确认 `hostname` 列表包含 `api.deepseek.com`

Body Rewrite 与 Script 都工作在 HTTPS 明文层，MITM 不生效则模型名改不了。

## 文件结构

```
daji-deepseek-surge/
├── modules/
│   ├── DajiDeepSeek.sgmodule          # 主模块，Body Rewrite（Surge 5.x+）
│   └── DajiDeepSeek.legacy.sgmodule   # 脚本版，兼容旧版 Surge
├── scripts/
│   ├── daji-model-rewrite.js          # 请求侧模型名改写
│   ├── daji-response-model-fix.js     # 响应侧模型名伪装（可选）
│   └── verify.sh                      # 网关连通性验证脚本
├── examples/
│   └── request.har.json               # 脱敏的请求样例
└── README.md
```

## 主模块内容

```ini
[Rule]
DOMAIN,api.deepseek.com,DIRECT

[Host]
api.deepseek.com = 3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club

[Body Rewrite]
http-request ^https?://api\.deepseek\.com(/v1)?/chat/completions type=json-match "model" value="deepseek-v4\.1-flash"

[MITM]
hostname = api.deepseek.com
skip-server-cert-verify = true
```

### 为什么需要 skip-server-cert-verify

`[Host]` 把流量发往 WorkBuddy 域名，Surge 以 `api.deepseek.com` 作 SNI 握手，目标证书的域名与 SNI 不一致，会校验失败。该开关只影响 Surge 自身对这一条链路的校验，不影响其它站点。

## 验证

装好模块后：

1. 打开 Daji Xcode 发一条消息，应能正常流式回复。
2. Surge → 请求日志（或 Tools → HTTP Capture）确认：
   - 实际连接主机是 `3000-....cloudstudio.club`
   - 请求体里 `"model":"deepseek-v4.1-flash"`
3. 若仍报 `模型限制不允許 deepseek-flash`，说明 Body Rewrite 没命中，依次检查：
   - MITM 是否真的开启
   - 证书是否在系统层被信任
   - Surge 版本是否支持 `type=json-match`（不支持就用 legacy 模块）

命令行验证网关本身（不经过 Surge）：

```bash
KEY="你的key" ./scripts/verify.sh
```

输出包含模型列表、非流式回复、流式前 3 包，能快速判断是网关问题还是模块问题。

## 兼容性与注意事项

`type=json-match` 在 Surge iOS 5.x / Mac 5.x 才有。旧版本请安装：

```
https://raw.githubusercontent.com/ssssbbbbg/daji-deepseek-surge/main/modules/DajiDeepSeek.legacy.sgmodule
```

legacy 模块依赖 `requires-body=1` 与脚本 `daji-model-rewrite.js`，同样需要 MITM。

若客户端会校验响应中的 `model` 字段，启用 `daji-response-model-fix.js` 把回包的 `deepseek-v4.1-flash` 改回 `deepseek-flash`。Daji Xcode 实测不校验，默认注释掉了，按需打开。

`thinking` 字段：WorkBuddy 的 `deepseek-v4.1-flash` 支持该模型原生推理（`always_reasoning: true`），客户端传 `{"type":"disabled"}` 目前不影响请求成功。若后续网关收紧参数校验，把 `daji-model-rewrite.js` 里的 `STRIP_THINKING` 设为 `true`。

## 许可

MIT
