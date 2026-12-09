const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadCodeGs(overrides = {}) {
  const codePath = path.join(__dirname, '..', 'google-apps-script', 'Code.gs');
  const source = fs.readFileSync(codePath, 'utf8');

  const sandbox = {
    console,
    Logger: { log: () => {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => ''
      })
    },
    Session: {
      getScriptTimeZone: () => 'Asia/Manila',
      getEffectiveUser: () => ({ getEmail: () => 'bot@example.com' })
    },
    Utilities: {
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
      newBlob: (bytes, contentType, name) => ({
        getBytes: () => bytes,
        getContentType: () => contentType,
        getName: () => name
      })
    },
    ScriptApp: {
      getOAuthToken: () => 'test-token'
    },
    DriveApp: overrides.DriveApp || {
      getFileById: () => { throw new Error('not mocked'); },
      getFolderById: () => { throw new Error('not mocked'); }
    },
    UrlFetchApp: overrides.UrlFetchApp || {
      fetch: () => ({ getResponseCode: () => 404, getContentText: () => '' })
    },
    GmailApp: overrides.GmailApp || {},
    ...overrides
  };

  vm.runInNewContext(source, sandbox, { filename: 'Code.gs' });
  return sandbox;
}

test('extractDriveLinksFromEmail_ extracts deduplicated file and folder IDs from Gmail Drive chips', () => {
  const gas = loadCodeGs();
  const plainBody = [
    '<https://drive.google.com/file/d/1cQUSMYQz7fu5lM7NkcCEREr37nJQM0lJ/view?usp=drivesdk>',
    '1000441186.jpg',
    '<https://drive.google.com/file/d/1cQUSMYQz7fu5lM7NkcCEREr37nJQM0lJ/view?usp=drivesdk>',
    '',
    '<https://drive.google.com/file/d/13cZXL6f4z6aYDM9K0DyeRm8lRB4OoT4X/view?usp=drivesdk>',
    '1000441155.jpg',
    '<https://drive.google.com/file/d/13cZXL6f4z6aYDM9K0DyeRm8lRB4OoT4X/view?usp=drivesdk>',
    '',
    'Extra link: https://drive.google.com/open?id=1Hq64CU62ltWR9h2bi-6H7dOEOnX55PRb',
    'Folder: https://drive.google.com/drive/folders/1FolderAbCdEfGhIjKlMnOpQrStUvWx'
  ].join('\r\n');

  const htmlBody = `
    <div>
      <a href="https://drive.google.com/uc?id=1yK__2hmr4APPXuIJ2q6axPlV_vYQfiOE&amp;export=download">photo</a>
      <img src="https://lh3.googleusercontent.com/d/1PrOiX56zdv-3W-S4KgvTibEV0fnPVVH2" />
    </div>
  `;

  const result = gas.extractDriveLinksFromEmail_(plainBody, htmlBody);

  assert.deepEqual(Array.from(result.fileIds), [
    '1cQUSMYQz7fu5lM7NkcCEREr37nJQM0lJ',
    '13cZXL6f4z6aYDM9K0DyeRm8lRB4OoT4X',
    '1yK__2hmr4APPXuIJ2q6axPlV_vYQfiOE',
    '1Hq64CU62ltWR9h2bi-6H7dOEOnX55PRb',
    '1PrOiX56zdv-3W-S4KgvTibEV0fnPVVH2'
  ]);
  assert.deepEqual(Array.from(result.folderIds), [
    '1FolderAbCdEfGhIjKlMnOpQrStUvWx'
  ]);
});

test('stripDriveAttachmentLinks_ removes Gmail Drive chips while preserving diary text', () => {
  const gas = loadCodeGs();
  const rawBody = [
    '(MONDAY)',
    'Great P-Day with the district!',
    '',
    '<https://drive.google.com/file/d/1cQUSMYQz7fu5lM7NkcCEREr37nJQM0lJ/view?usp=drivesdk>',
    '1000441186.jpg',
    '<https://drive.google.com/file/d/1cQUSMYQz7fu5lM7NkcCEREr37nJQM0lJ/view?usp=drivesdk>',
    '',
    '-VERSE- (Alma 26:12)'
  ].join('\r\n');

  const cleaned = gas.stripDriveAttachmentLinks_(rawBody);
  assert.equal(cleaned, '(MONDAY)\nGreat P-Day with the district!\n\n-VERSE- (Alma 26:12)');
});

test('collectEmailImageItems_ and encodeImageItem_ combine direct attachments and Drive images', () => {
  const fakeJpgBytes = Buffer.from('fake-jpeg-bytes');
  const makeDriveFile = (id, name, mimeType, bytes) => ({
    getId: () => id,
    getName: () => name,
    getMimeType: () => mimeType,
    getSize: () => bytes.length,
    getBlob: () => ({
      getBytes: () => bytes,
      getContentType: () => mimeType,
      getName: () => name
    })
  });

  const driveFiles = {
    '1FileImageAAAAAAA': makeDriveFile('1FileImageAAAAAAA', 'monday.jpg', 'image/jpeg', fakeJpgBytes),
    '1FilePdfBBBBBBBBB': makeDriveFile('1FilePdfBBBBBBBBB', 'notes.pdf', 'application/pdf', Buffer.from('pdf')),
    '1FolderPhotoCCCCC': makeDriveFile('1FolderPhotoCCCCC', 'district.png', 'image/png', fakeJpgBytes)
  };

  const gas = loadCodeGs({
    DriveApp: {
      getFileById: (id) => {
        if (!driveFiles[id]) throw new Error('Not found');
        return driveFiles[id];
      },
      getFolderById: (id) => {
        if (id !== '1FolderIdDDDDDDDD') throw new Error('Folder not found');
        const list = [driveFiles['1FolderPhotoCCCCC']];
        let idx = 0;
        return {
          getFiles: () => ({
            hasNext: () => idx < list.length,
            next: () => list[idx++]
          })
        };
      }
    }
  });

  const fakeMessage = {
    getAttachments: () => [
      {
        getName: () => 'direct.jpg',
        getContentType: () => 'image/jpeg',
        getBytes: () => fakeJpgBytes
      }
    ],
    getPlainBody: () => [
      'https://drive.google.com/file/d/1FileImageAAAAAAA/view?usp=drivesdk',
      'https://drive.google.com/file/d/1FilePdfBBBBBBBBB/view?usp=drivesdk',
      'https://drive.google.com/drive/folders/1FolderIdDDDDDDDD'
    ].join('\n'),
    getBody: () => ''
  };

  const items = gas.collectEmailImageItems_(fakeMessage);
  assert.equal(items.length, 3);

  const encoded = items.map((item, i) => gas.encodeImageItem_(item, 800, i + 1));
  assert.deepEqual(
    JSON.parse(JSON.stringify(encoded.map(e => ({ filename: e.filename, mimeType: e.mimeType, hasDataUri: e.dataUri.startsWith('data:image/') })))),
    [
      { filename: 'direct.jpg', mimeType: 'image/jpeg', hasDataUri: true },
      { filename: 'district.png', mimeType: 'image/png', hasDataUri: true },
      { filename: 'monday.jpg', mimeType: 'image/jpeg', hasDataUri: true }
    ]
  );
});
