/**
 * daji-model-rewrite.js
 * Surge http-request 脚本：把 Daji Xcode 写死的模型名改写为 WorkBuddy 网关白名单内的 ID。
 *
 * 用法：在 .sgmodule 的 [Script] 段中用
 *   http-request ^https?://api\.deepseek\.com(/v1)?/chat/completions script-path=daji-model-rewrite.js requires-body=1 binary-mode=0
 *
 * 可调参数见下方 CONFIG。
 */

const CONFIG = {
  // 网关白名单内的目标模型 ID
  TARGET_MODEL: "deepseek-v4.1-flash",

  // 需要被改写的来源模型名（客户端写死的那些）
  SOURCE_MODELS: [
    "deepseek-flash",
    "deepseek-chat",
    "deepseek-reasoner",
    "deepseek-v3",
    "deepseek-v3.1",
    "deepseek-v3.2",
    "deepseek-v4",
    "deepseek-v4-pro",
  ],

  // 是否移除 thinking 字段（WorkBuddy 侧部分模型不接受 thinking 参数）
  STRIP_THINKING: false,

  // 是否把 max_tokens 限制在某个上限（网关单次输出上限，留 0 表示不处理）
  MAX_TOKENS_CAP: 0,
};

function rewriteRequest($request) {
  let body = $request.body;
  if (!body) {
    return $request;
  }

  let obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    // 不是 JSON（极少见），原样放行
    return $request;
  }

  if (!obj || typeof obj !== "object") {
    return $request;
  }

  // 1) 改写 model
  if (typeof obj.model === "string") {
    const lower = obj.model.toLowerCase();
    const hit = CONFIG.SOURCE_MODELS.some(
      (m) => lower === m.toLowerCase() || lower.indexOf(m.toLowerCase()) === 0
    );
    // 无论是否命中来源列表，只要不是目标 ID 就统一改写，
    // 避免客户端传入网关不认识的别名导致 400 model not allowed。
    if (obj.model !== CONFIG.TARGET_MODEL) {
      obj.model = CONFIG.TARGET_MODEL;
    }
    void hit;
  } else {
    // 客户端没传 model，补上
    obj.model = CONFIG.TARGET_MODEL;
  }

  // 2) 可选：清理 thinking 字段
  if (CONFIG.STRIP_THINKING && obj.thinking !== undefined) {
    delete obj.thinking;
  }

  // 3) 可选：限制 max_tokens
  if (CONFIG.MAX_TOKENS_CAP > 0) {
    const cap = CONFIG.MAX_TOKENS_CAP;
    if (typeof obj.max_tokens === "number" && obj.max_tokens > cap) {
      obj.max_tokens = cap;
    }
    if (typeof obj.max_completion_tokens === "number" && obj.max_completion_tokens > cap) {
      obj.max_completion_tokens = cap;
    }
  }

  $request.body = JSON.stringify(obj);
  return $request;
}

// Surge 入口
if (typeof $request !== "undefined") {
  $done(rewriteRequest($request));
} else {
  $done({});
}
