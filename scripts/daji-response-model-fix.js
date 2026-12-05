/**
 * daji-response-model-fix.js
 * Surge http-response 脚本：修正 SSE 响应里的 model 字段。
 *
 * 背景：部分客户端会校验响应体中的 model 是否等于自己请求时传入的值。
 * 网关回包中是 deepseek-v4.1-flash，而客户端预期 deepseek-flash，
 * 于是抛出「模型不匹配」。本脚本把回包里的字段改回客户端预期的名字。
 *
 * 注意：需要 binary-mode=1，因为流式 SSE 响应不是纯文本 UTF-8 结构。
 */

const CONFIG = {
  // 客户端预期的模型名（回包里要伪装成的名字）
  CLIENT_MODEL: "deepseek-flash",
  // 网关实际返回的模型名（用于匹配替换，避免误改）
  GATEWAY_MODELS: ["deepseek-v4.1-flash", "deepseek-v4.1-flash-sg", "deepseek-v4-pro"],
};

function fixResponse($response) {
  if (typeof $response.body === "undefined" || $response.body === null) {
    return $response;
  }

  // 只在 2xx 且内容类型为 SSE 或 JSON 时处理
  const headers = $response.headers || {};
  const ct = (headers["Content-Type"] || headers["content-type"] || "").toLowerCase();
  const isSSE = ct.indexOf("text/event-stream") >= 0;
  const isJSON = ct.indexOf("application/json") >= 0;
  if (!isSSE && !isJSON) {
    return $response;
  }

  let text;
  try {
    text = typeof $response.body === "string"
      ? $response.body
      : new TextDecoder("utf-8").decode(new Uint8Array($response.body));
  } catch (e) {
    return $response;
  }

  let changed = false;
  for (const gm of CONFIG.GATEWAY_MODELS) {
    if (text.indexOf(gm) >= 0) {
      text = text.split(gm).join(CONFIG.CLIENT_MODEL);
      changed = true;
    }
  }

  if (changed) {
    $response.body = text;
  }
  return $response;
}

if (typeof $response !== "undefined") {
  $done(fixResponse($response));
} else {
  $done({});
}
