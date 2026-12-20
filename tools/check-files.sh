#!/bin/sh
# Fails if any file the page loads is not tracked by git (e.g. blocked by .gitignore).
cd "$(dirname "$0")/.."
missing=0
for f in $(grep -ohE "(src|href)=\"(js|css)/[^\"?]+" index.html | sed -E 's/^(src|href)="//') \
         $(grep -ohE "from '\./[a-z-]+\.js" js/*.js | sed "s#from '\./#js/#"); do
  git ls-files --error-unmatch "$f" >/dev/null 2>&1 || { echo "NOT IN GIT: $f"; missing=1; }
done
# every relative import must carry the same ?v= stamp (else the page loads two copies of a module)
if grep -n "from '\./[a-z-]*\.js'" js/*.js; then echo "UNVERSIONED IMPORT above: run sh tools/bump-version.sh"; missing=1; fi
n=$(grep -ohE "\?v=[0-9]+" index.html js/*.js | sort -u | wc -l)
[ "$n" -gt 1 ] && { echo "MIXED VERSION STAMPS: run sh tools/bump-version.sh"; missing=1; }
[ $missing = 0 ] && echo "all page files tracked, one version stamp"
exit $missing
