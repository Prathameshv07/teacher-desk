// Safety net (classic script, not a module): if the app's code fails to start,
// show a message and a button that reloads with fresh files, instead of a
// silent, unclickable page.
(function () {
  var firstError = '';
  window.addEventListener('error', function (e) {
    if (!firstError) firstError = (e && e.message) ? e.message : 'unknown error';
  }, true);
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (window.__deskStarted) return;
      var box = document.createElement('div');
      box.className = 'boot-fail';
      var p = document.createElement('p');
      p.textContent = 'The page did not load completely (usually old files cached on this device).';
      var d = document.createElement('p');
      d.className = 'hint';
      d.textContent = firstError ? 'Details: ' + firstError : '';
      var b = document.createElement('button');
      b.className = 'primary';
      b.textContent = 'Reload with fresh files';
      b.addEventListener('click', function () { location.replace(location.pathname + '?fresh=' + Date.now()); });
      box.appendChild(p); box.appendChild(d); box.appendChild(b);
      document.body.insertBefore(box, document.body.firstChild);
    }, 3000);
  });
})();
