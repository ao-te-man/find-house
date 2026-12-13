#!/bin/zsh
cd "$(dirname "$0")"

echo "📦 正在同步最新地图标记到 docs/ 静态只读目录..."
curl -s -X POST http://127.0.0.1:4567/api/build-static >/dev/null 2>&1 || true

git add -A
if git diff --cached --quiet; then
  echo "✅ 当前没有新的修改需要推送。"
  exit 0
fi

TIMESTAMP=$(date "+%Y-%m-%d %H:%M:%S")
git commit -m "Update Shenzhen rental map ($TIMESTAMP)"
echo "🚀 正在推送到 GitHub (ao-te-man/find-house)..."
git push origin main
echo "✅ 推送完成！EdgeOne Makers / GitHub Pages 将在几秒内自动更新。"
