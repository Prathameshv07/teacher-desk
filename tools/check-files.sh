#!/bin/sh
# Fails if any file the page loads is not tracked by git (e.g. blocked by .gitignore).
cd "$(dirname "$0")/.."
missing=0
for f in $(grep -ohE "(src|href)=\"(js|css)/[^\"?]+" index.html | sed -E 's/^(src|href)="//') \
         $(grep -ohE "from '\./[a-z-]+\.js" js/*.js | sed "s#from '\./#js/#"); do
  git ls-files --error-unmatch "$f" >/dev/null 2>&1 || { echo "NOT IN GIT: $f"; missing=1; }
done
[ $missing = 0 ] && echo "all page files tracked"
exit $missing
