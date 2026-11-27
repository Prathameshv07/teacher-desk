#!/bin/sh
# Stamp every CSS/JS reference with one version, so phones never mix old and
# new files after an update. Run before every push:  sh tools/bump-version.sh
set -e
cd "$(dirname "$0")/.."
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(href=\"css/style\.css)(\?v=[0-9]+)?\"#\1?v=$V\"#; s#(src=\"js/(app|boot-check)\.js)(\?v=[0-9]+)?\"#\1?v=$V\"#g" index.html
for f in js/*.js; do
  sed -i -E "s#(from '\./[a-z-]+\.js)(\?v=[0-9]+)?'#\1?v=$V'#g" "$f"
done
sed -i -E "s#(export const VERSION = ')[0-9]*(';)#\1$V\2#" js/config.js
echo "version $V"
