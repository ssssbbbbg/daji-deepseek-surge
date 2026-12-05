#!/usr/bin/env bash
# verify.sh — 验证 WorkBuddy 网关与 deepseek-v4.1-flash 是否可用
#
# 用法：
#   KEY="你的key" ./verify.sh
#   KEY="你的key" BASE="https://其他网关/v1" ./verify.sh
#
# 默认读取环境变量 KEY；未设置时提示。

set -u

BASE="${BASE:-https://3000-4d26044913044d1292fd301d2de6c94d.e2b.bj7.sandbox.cloudstudio.club}"
MODEL="${MODEL:-deepseek-v4.1-flash}"

if [ -z "${KEY:-}" ]; then
  echo "缺少 KEY 环境变量。示例："
  echo '  KEY="860c...936c" ./verify.sh'
  exit 1
fi

BASE="${BASE%/}"

echo "网关: $BASE"
echo "模型: $MODEL"
echo

echo "== 1) 连通性 =="
curl -sS -m 15 -o /dev/null -w "GET $BASE/ -> %{http_code}\n" "$BASE/" || true
curl -sS -m 15 -o /dev/null -w "GET $BASE/health -> %{http_code}\n" "$BASE/health" || true
echo

echo "== 2) 模型列表（过滤白名单）=="
curl -sS -m 20 -H "Authorization: Bearer $KEY" "$BASE/v1/models" \
  | python3 -c 'import sys,json
try:
    d=json.load(sys.stdin)
    ids=[m.get("id") for m in d.get("data",[])]
    print("共 %d 个模型" % len(ids))
    for i in ids: print("  -", i)
except Exception as e:
    print("解析失败:", e)'
echo

echo "== 3) 非流式对话 =="
curl -sS -m 90 -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d "{\"model\":\"$MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"用一句话回复：链路正常\"}],\"max_tokens\":64,\"stream\":false}" \
  "$BASE/v1/chat/completions" \
  | python3 -c 'import sys,json
try:
    d=json.load(sys.stdin)
    if "error" in d:
        print("错误:", d["error"].get("message"))
    else:
        c=d["choices"][0]["message"]
        print("模型:", d.get("model"))
        print("内容:", (c.get("content") or "").strip()[:200])
except Exception as e:
    print("解析失败:", e)'
echo

echo "== 4) 流式对话（只看前 3 包）=="
curl -sS -m 60 -N -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d "{\"model\":\"$MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"max_tokens\":20,\"stream\":true}" \
  "$BASE/v1/chat/completions" 2>/dev/null | head -c 700
echo
echo
echo "== 完成 =="
