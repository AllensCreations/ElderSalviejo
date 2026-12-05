// Size each appendix tile from the real photo, not from stored metadata
(function () {
  function getArchivedPhotoPath(slug, entry, index) {
    if (!slug || !entry || !entry.imageFilename) return '';
    var mime = typeof entry.image === 'string' && entry.image.match(/^data:image\/([a-z0-9+.-]+)/i);
    var mimeExt = mime && mime[1].toLowerCase() === 'jpeg' ? 'jpg' : (mime && mime[1].toLowerCase());
    var filenameExt = String(entry.imageFilename).match(/\.([a-z0-9]+)$/i);
    var ext = mimeExt || (filenameExt && filenameExt[1].toLowerCase()) || 'jpg';
    if (ext === 'jpeg') ext = 'jpg';
    if (!/^(jpg|png|webp|gif)$/.test(ext)) ext = 'jpg';
    return '/vault/gallery/photos/' + encodeURIComponent(slug) + '-' + (index + 1) + '.' + ext;
  }

  function getPhotoCaptureTime(entry) {
    if (!entry) return '';
    function format24Hour(hour, minute) {
      var hour12 = hour % 12 || 12;
      return hour12 + ':' + minute + ' ' + (hour >= 12 ? 'PM' : 'AM') + ' PHT';
    }
    function readTime(value) {
      if (typeof value !== 'string') return '';
      var text = value.trim();
      var ampm = text.match(/\b(1[0-2]|0?[1-9]):([0-5]\d)(?::[0-5]\d)?\s*(AM|PM)\b/i);
      if (ampm) return Number(ampm[1]) + ':' + ampm[2] + ' ' + ampm[3].toUpperCase();
      var twentyFourHour = text.match(/(?:\b|T)([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s*(?:PHT|UTC|Z))?\b/i);
      if (twentyFourHour) return format24Hour(Number(twentyFourHour[1]), twentyFourHour[2]);
      return '';
    }

    var capturedTime = readTime(entry.capturedTime);
    if (capturedTime) return capturedTime;
    var metadataTime = [entry.capturedDateTime, entry.archivalStamp, entry.dateTime]
      .map(readTime)
      .find(Boolean);
    if (metadataTime) return metadataTime;

    var filename = String(entry.imageFilename || entry.filename || '');
    var filenameTime = filename.match(/(?:^|[_-])\d{8}[_-]([01]\d|2[0-3])([0-5]\d)([0-5]\d)(?:\.[^.]+)?$/i);
    if (filenameTime) return format24Hour(Number(filenameTime[1]), filenameTime[2]);
    return readTime(entry.time);
  }

  window.getArchivedPhotoPath = getArchivedPhotoPath;
  window.getPhotoCaptureTime = getPhotoCaptureTime;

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
