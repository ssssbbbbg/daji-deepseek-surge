# Daji Xcode ↔ WorkBuddy DeepSeek V4.1 · Surge 模块

把写死 `api.deepseek.com` 与 `deepseek-flash` 的客户端（Daji Xcode 等 iOS App），通过 Surge 转发到 WorkBuddy 的 OpenAI 兼容网关，并把模型名改写为网关白名单内的 `deepseek-v4.1-flash`。

## 问题是什么

Daji Xcode 的请求（实测抓包）：

```
POST https://api.deepseek.com/v1/chat/completions
Authorization: Bearer <key>
{"model":"deepseek-flash","thinking":{"type":"disabled"},"stream":true,"max_tokens":8192,"tool_choice":"auto",...}
```

两个写死点无法在 App 内修改：

1. **域名** `api.deepseek.com` —— 直连超时（出口不可达）。
2. **模型名** `deepseek-flash` —— WorkBuddy 网关白名单里没有这个 ID，返回 400：

```
API Key「未命名」的模型限制不允許 deepseek-flash。
該 Key 目前允許：deepseek-v4-pro、deepseek-v4.1-flash、... step-5。
```

所以必须在链路上做两件事：**转发域名** + **改写模型名**。

## 关键：必须用 URL Rewrite，不能用 Host

这是本仓库最容易踩的坑。WorkBuddy 网关位于腾讯云 CDN 之后，**CDN 依据 TLS SNI 选择后端站点**：

| SNI | 返回证书 | 结果 |
| --- | --- | --- |
| `3000-....cloudstudio.club`（网关域名） | `CN=cloudstudio.club` | HTTP 200，正常 |
| `api.deepseek.com`（官方域名） | `CN=*.cdn.myqcloud.com` | 证书域名不匹配，TLS 失败 |

`[Host]` 只改变 DNS 解析结果，不改 SNI。Surge 仍以 `api.deepseek.com` 做 TLS 握手，网关 CDN 无法识别该 SNI，回落返回 CDN 通用证书，客户端因此报：

```
A TLS error caused the secure connection to fail.
```

`[URL Rewrite]` 会把整条请求替换成目标 URL，Surge 随即**以目标域名新建一条完整的 TLS 连接**，SNI 与证书都正确。因此主模块用 URL Rewrite，MITM 里也把两个域名都列出，且**不再需要 `skip-server-cert-verify`**。

## 网关与可用模型

- 网关：`https://3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club`
- 协议：OpenAI 兼容（`/v1/chat/completions`、`/v1/models`、SSE 流式、`tool_calls`）
- 目标模型：`deepseek-v4.1-flash`（1M 上下文，128K 输出，推理模型，支持视觉与工具调用）

## 安装

### 从 URL 安装（推荐）

```
https://cdn.jsdelivr.net/gh/ssssbbbbg/daji-deepseek-surge@main/modules/DajiDeepSeek.sgmodule
```

旧版 Surge（不支持 `type=json-match`）：

```
https://cdn.jsdelivr.net/gh/ssssbbbbg/daji-deepseek-surge@main/modules/DajiDeepSeek.legacy.sgmodule
```

GitHub 直连备用：

```
https://raw.githubusercontent.com/ssssbbbbg/daji-deepseek-surge/main/modules/DajiDeepSeek.sgmodule
```

### MITM 前置（必做）

1. Surge → 设置 → MITM → 安装证书描述文件
2. iOS 设置 → 通用 → 关于本机 → 证书信任设置 → 信任 Surge 根证书
3. Surge → 设置 → MITM → 打开 MITM 开关
4. 确认 `hostname` 列表包含 `api.deepseek.com` 与网关域名（模块已写好）

URL Rewrite 与 Body Rewrite 都在 HTTPS 明文层工作，MITM 没开到位就无效。

## 文件结构

```
daji-deepseek-surge/
├── modules/
│   ├── DajiDeepSeek.sgmodule            # 主模块（URL Rewrite + Body Rewrite）
│   ├── DajiDeepSeek.urlrewrite.sgmodule # 同主模块的独立说明版
│   └── DajiDeepSeek.legacy.sgmodule     # 脚本版，兼容旧版 Surge
├── scripts/
│   ├── daji-model-rewrite.js            # 请求侧模型名改写
│   ├── daji-response-model-fix.js       # 响应侧模型名伪装（可选）
│   └── verify.sh                        # 网关连通性验证
├── examples/
│   ├── request.har.json                 # 脱敏请求样例
│   ├── daji-xcode-request.full.json     # 完整 body 结构
│   └── model-map.json                   # 模型映射表
└── README.md
```

## 主模块内容

```ini
[Rule]
DOMAIN,api.deepseek.com,DIRECT

[URL Rewrite]
^https?://api\.deepseek\.com/(.*)$  https://3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club/$1  307

[Body Rewrite]
http-request ^https://3000-4d26044913044d1292fd301d2de6c94d\.e2b\.bj7\.sandbox\.cloudstudio\.club/v1/chat/completions type=json-match "model" value="deepseek-v4\.1-flash"

[MITM]
hostname = api.deepseek.com, 3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club
skip-server-cert-verify = false
```

## 验证

命令行验证网关本身（不经过 Surge）：

```bash
KEY="你的key" ./scripts/verify.sh
```

App 内验证，Surge 请求日志应显示：

- 请求 URL 已变成 `3000-....cloudstudio.club/v1/chat/completions`
- 请求体 `"model":"deepseek-v4.1-flash"`
- 响应 200 且流式输出

## 故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `A TLS error caused the secure connection to fail` | 用了 `[Host]`，SNI 错误 | 改用本模块的 `[URL Rewrite]` |
| `模型限制不允許 deepseek-flash` | Body Rewrite 未命中 | 检查 MITM 是否开启、证书是否信任、Surge 版本是否支持 `json-match` |
| 请求日志里没有该请求 | MITM 未接管该域名 | 把 `api.deepseek.com` 加入 MITM hostname |
| 401 invalid api key | 填了 DeepSeek 官方 key | 换成 WorkBuddy 面板发放的 key |
| 重定向后 method 变成 GET | 用了 301/302 | 必须用 307 |

## 兼容性

`type=json-match` 需要 Surge iOS 5.x / Mac 5.x。旧版本请装 `DajiDeepSeek.legacy.sgmodule`，它用 `daji-model-rewrite.js` 脚本完成同样的改写。

若客户端会校验响应中的 `model` 字段，启用 `daji-response-model-fix.js` 把回包的 `deepseek-v4.1-flash` 改回 `deepseek-flash`。Daji Xcode 实测不校验。

## 许可

MIT
