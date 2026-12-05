// Size each appendix tile from the real photo, not from stored metadata
(function () {
  function fit(img) {
    var tile = img.closest && img.closest('.appendix-row-tile');
    if (!tile || !img.naturalWidth || !img.naturalHeight) return;
    var r = (img.naturalWidth / img.naturalHeight).toFixed(4);
    tile.style.setProperty('flex', r + ' ' + r + ' 0%');
  }
  function fitAll() { Array.prototype.forEach.call(document.images, fit); }
  document.addEventListener('load', function (e) {
    if (e.target.tagName === 'IMG') fit(e.target);
  }, true);
  window.addEventListener('load', fitAll);
  window.addEventListener('beforeprint', fitAll);
})();
