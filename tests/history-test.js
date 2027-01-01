const { open, resetApp, seedPhoto, realErrors } = require('./harness');
const { finish, isTrue } = require('./expect');

// Opening a picture used to throw the last one away. Each one is now kept
// under keys of its own, and the pictures opened before the one in hand can
// be stepped through from the menu or the strip - round, so stepping on long
// enough comes back to where it started. This holds what is kept, what is
// shown, and that the two never disagree, whatever order things happen in.
(async () => {
  const { browser, context, page, errors } = await open({ device: 'iPhone 13', settle: 400 });
  const r = {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // In the page: what is on screen, and what the store says is in hand.
  const state = () => page.evaluate(async () => {
    const d = ctx.getImageData(5, 5, 1, 1).data;
    const stored = pictures.current ? await dbGet(`doc:${pictures.current}`) : null;
    return {
      size: img ? [img.naturalWidth, img.naturalHeight] : null,
      pixel: `rgb(${d[0]},${d[1]},${d[2]})`,
      shapes: shapes.map(s => s.type),
      name: sourceFileName,
      storedName: stored ? stored.fileName : null,
      undo: undoStack.length,
    };
  });
  const earlierNames = () => page.evaluate(async () =>
    Promise.all(pictures.earlier.map(async id => (await dbGet(`doc:${id}`)).fileName)));
  const menu = () => page.evaluate(() => {
    openContextMenu(10, 10, null);
    const labels = [...document.querySelectorAll('#contextMenu button')].map(b => b.textContent);
    closeContextMenu();
    return labels;
  });
  const step = async label => {
    await page.evaluate(l => {
      openContextMenu(10, 10, null);
      [...document.querySelectorAll('#contextMenu button')].find(b => b.textContent === l).click();
    }, label);
    await page.waitForTimeout(700);
  };
  // A File made in the page, for loads the suite needs to hold back or race.
  const makeFile = `(w, h, name) => new Promise(res => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.toBlob(b => res(new File([b], name, { type: 'image/png' })), 'image/png');
  })`;
  // Makes every put of a key matching `test` throw an error named `name`.
  const failPuts = `(test, name) => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (test(key, value)) throw new DOMException('Refused by the test', name);
      return put.call(this, value, key);
    };
    return () => { IDBObjectStore.prototype.put = put; };
  }`;

  r.menuEmpty = await menu();

  // ---- Stepping round ----
  await seedPhoto(page, { width: 400, height: 300, colour: '#ff0000', name: 'red.png' });
  await page.evaluate(() => recordUndo(() => shapes.push({ type: 'rect', x: 50, y: 50, w: 100, h: 80,
    rotation: 0, color: '#000000', size: 3, fill: false, id: newShapeId() })));
  await seedPhoto(page, { width: 500, height: 300, colour: '#0000ff', name: 'blue.png' });
  // Each picture gets a drawing of its own.
  await page.evaluate(() => { shapes = [{ type: 'ellipse', x: 60, y: 60, w: 90, h: 70,
    rotation: 0, color: '#000000', size: 3, fill: false, id: newShapeId() }]; redraw(); });
  await seedPhoto(page, { width: 600, height: 300, colour: '#00ff00', name: 'green.png' });

  r.menuFull = await menu();
  r.green = await state();
  await step('Previous image');
  r.prev1 = await state();
  await step('Previous image');
  r.prev2 = await state();
  await step('Previous image');
  r.prev3 = await state(); // round to green
  await step('Next image');
  r.next1 = await state(); // back to red

  // Where it has got to survives a reload, and so does the list.
  await page.waitForTimeout(1000);
  await page.reload();
  await page.waitForTimeout(1200);
  r.reloaded = await state();
  await step('Next image');
  r.afterReload = await state();

  // The list stops at its limit, keeping the newest.
  for (let i = 0; i < 14; i++) {
    await seedPhoto(page, { width: 100 + i, height: 100, name: `n${i}.png`, settle: 250 });
  }
  r.limit = await page.evaluate(() => PICTURE_LIMIT);
  r.earlierAtLimit = await earlierNames();

  // ---- A file that will not decode changes nothing ----
  r.badBefore = await state();
  await page.evaluate(() => processImageFile(new File(['not a picture'], 'scan.tif', { type: 'image/tiff' })));
  await page.waitForTimeout(700);
  r.badAfter = await state();
  r.badToast = await page.evaluate(() => document.getElementById('toast').textContent);
  await page.reload();
  await page.waitForTimeout(1200);
  r.badReloaded = await state();

  // ---- A load whose write fails changes nothing, undo steps included ----
  r.failedOpen = await page.evaluate(async ({ makeFile, failPuts }) => {
    recordUndo(() => shapes.push({ type: 'rect', x: 20, y: 20, w: 30, h: 30, rotation: 0,
      color: '#000000', size: 3, fill: false, id: newShapeId() }));
    const before = { name: sourceFileName, shapes: shapes.length, undo: undoStack.length };
    const file = await eval(makeFile)(321, 123, 'big.png');
    const restore = eval(failPuts)(key => key.startsWith('file:'), 'QuotaExceededError');
    let opened;
    try { opened = await processImageFile(file); } finally { restore(); }
    const toast = document.getElementById('toast').textContent;
    // And saving still works afterwards, of the picture shown.
    await saveSession();
    const stored = await dbGet(`doc:${pictures.current}`);
    return { before, opened, name: sourceFileName, shapes: shapes.length, undo: undoStack.length,
      toast, storedShapes: stored.shapes.length, storedName: stored.fileName };
  }, { makeFile, failPuts });

  // ---- Full storage drops the oldest earlier pictures, not the open ----
  // Nothing else shrinks the list, so refusing the open refused every open
  // from then on. The picture being replaced is the last thing given up.
  r.fullStorage = await page.evaluate(async ({ makeFile, failPuts }) => {
    const replaced = pictures.current;
    const file = await eval(makeFile)(260, 90, 'fits.png');
    const restore = eval(failPuts)((key, value) => key === 'pictures' && value.earlier.length > 2,
      'QuotaExceededError');
    let opened;
    try { opened = await processImageFile(file); } finally { restore(); }
    return { opened, name: sourceFileName, earlier: pictures.earlier.length,
      keptReplaced: pictures.earlier[0] === replaced,
      toast: document.getElementById('toast').textContent };
  }, { makeFile, failPuts });

  // ---- Only a full disk trims the list ----
  r.otherFailure = await page.evaluate(async ({ makeFile, failPuts }) => {
    const before = pictures.earlier.length;
    const file = await eval(makeFile)(270, 90, 'unlucky.png');
    const restore = eval(failPuts)((key, value) => key === 'pictures' && value.earlier.length > 1,
      'UnknownError');
    let opened;
    try { opened = await processImageFile(file); } finally { restore(); }
    return { opened, before, after: pictures.earlier.length };
  }, { makeFile, failPuts });

  // ---- A switch whose write fails changes nothing ----
  r.failedSwitch = await page.evaluate(async failPuts => {
    const before = { name: sourceFileName, index: JSON.stringify(pictures) };
    const restore = eval(failPuts)(key => key === 'pictures', 'QuotaExceededError');
    try { await stepPicture(1); } finally { restore(); }
    const stored = JSON.stringify(await dbGet('pictures'));
    return { before, name: sourceFileName, index: JSON.stringify(pictures), stored,
      toast: document.getElementById('toast').textContent };
  }, failPuts);

  // ---- An earlier picture that will not decode still comes up ----
  // Its drawing without the picture: refused, it blocked every entry behind
  // it. Its file is kept - a decode can fail once and work later - and stays
  // with it when the ring moves on.
  // Its drawing stays where it was drawn: taken for a blank page, it was
  // reflowed to the screen and saved that way, and sat shrunk in the corner
  // once the photo decoded again. And Clear still offers to clear it.
  r.unreadable = await page.evaluate(async () => {
    const id = pictures.earlier[0];
    const doc = await dbGet(`doc:${id}`);
    const mark = { type: 'rect', x: 30, y: 20, w: 40, h: 30, rotation: 0, color: '#000000',
      size: 3, fill: false, id: 900 };
    await dbPutAll([[`doc:${id}`, { ...doc, shapes: [mark] }],
      [`file:${id}`, new Blob(['not a picture'], { type: 'image/png' })]]);
    await stepPicture(1);
    const shown = { current: pictures.current === id, hasImage: !!img,
      toast: document.getElementById('toast').textContent,
      canvasKept: canvas.width === doc.canvasW && canvas.height === doc.canvasH,
      markKept: shapes[0].x === mark.x && shapes[0].w === mark.w };
    // With nothing drawn, so only the file can be what Clear offers to clear.
    const drawn = shapes;
    shapes = [];
    showClearOptions();
    shown.clearOffered = document.getElementById('clearModal').style.display === 'block';
    closeClearOptions();
    shapes = drawn;
    await stepPicture(1);
    const stored = (await dbGet(`doc:${id}`)).shapes[0];
    return { ...shown, movedOn: pictures.current !== id, stillListed: pictures.earlier.includes(id),
      fileKept: !!(await dbGet(`file:${id}`)), storedMarkKept: stored.x === mark.x && stored.w === mark.w };
  });

  // ---- A store that cannot be read is not written over ----
  // Read at start-up and left empty when that failed, the list was written
  // over by the first save, and every picture on it was lost.
  // And when the start-up restore fails, the page left on screen is blank,
  // not the stored picture: a later turn must not save that page over it, or
  // clear it away, as if it were.
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('failPicturesRead')) return;
    sessionStorage.removeItem('failPicturesRead');
    const get = IDBObjectStore.prototype.get;
    let failed = false;
    IDBObjectStore.prototype.get = function (key) {
      if (key === 'pictures' && !failed) {
        failed = true;
        throw new DOMException('Refused by the test', 'UnknownError');
      }
      return get.call(this, key);
    };
  });
  const stored = await page.evaluate(async () => {
    sessionStorage.setItem('failPicturesRead', '1');
    return { id: pictures.current, doc: JSON.stringify(await dbGet(`doc:${pictures.current}`)) };
  });
  await page.reload();
  await page.waitForTimeout(1200);
  r.unreadableStore = await page.evaluate(async stored => {
    // The page on screen is blank: the stored picture did not come up.
    const blank = !img && shapes.length === 0;
    shapes.push({ type: 'rect', x: 10, y: 10, w: 40, h: 30, rotation: 0, color: '#000000',
      size: 3, fill: false, id: newShapeId() });
    await saveSession();
    const afterSave = {
      docUntouched: JSON.stringify(await dbGet(`doc:${stored.id}`)) === stored.doc,
      oneStepBack: pictures.earlier[0] === stored.id,
      pageIsItsOwn: !!pictures.current && pictures.current !== stored.id,
    };
    await clearEverything();
    return { blank, ...afterSave, survivesClear: !!(await dbGet(`file:${stored.id}`)) };
  }, stored);

  // ---- A picture whose document is missing comes back as the photo ----
  await page.evaluate(async () => {
    await stepPicture(1); // a photo in hand, the stored picture from above
    await dbPut(`doc:${pictures.current}`, null);
  });
  await page.reload();
  await page.waitForTimeout(1200);
  r.missingDoc = await page.evaluate(() => ({ hasImage: !!img, shapes: shapes.length }));

  // ---- Clear everything takes the undo steps with it ----
  r.clearThenUndo = await page.evaluate(async () => {
    // A shape already there, so the step's before-state is not an empty page
    // that an undo past the clear would be indistinguishable from.
    shapes.push({ type: 'ellipse', x: 60, y: 60, w: 40, h: 30, rotation: 0,
      color: '#000000', size: 3, fill: false, id: newShapeId() });
    recordUndo(() => shapes.push({ type: 'rect', x: 10, y: 10, w: 40, h: 30, rotation: 0,
      color: '#000000', size: 3, fill: false, id: newShapeId() }));
    const stepsBefore = undoStack.length;
    await clearEverything();
    undoLastAction();
    return { stepsBefore, shapes: shapes.length, undo: undoStack.length, current: pictures.current };
  });

  // ---- Picture changes take turns ----
  // Started together, each used to store its file and then find the other had
  // put a different picture on screen.
  r.overlap = await page.evaluate(async makeFile => {
    const file = await eval(makeFile)(222, 111, 'first.png');
    await Promise.all([
      processImageFile(file),
      processImageFile(new File(['not a picture'], 'second.tif', { type: 'image/tiff' })),
      stepPicture(1),
    ]);
    const stored = await createImageBitmap(await dbGet(`file:${pictures.current}`));
    return { shown: [img.naturalWidth, img.naturalHeight], stored: [stored.width, stored.height],
      name: sourceFileName, storedName: (await dbGet(`doc:${pictures.current}`)).fileName };
  }, makeFile);
  // Clear pressed while a picture is still loading clears that one.
  r.clearDuringLoad = await page.evaluate(async makeFile => {
    const file = await eval(makeFile)(333, 111, 'late.png');
    await Promise.all([processImageFile(file), clearEverything()]);
    return { shown: !!img, current: pictures.current };
  }, makeFile);
  await seedPhoto(page, { width: 340, height: 120, name: 'after-clear.png' });

  // ---- Gestures in hand when the picture changes ----
  const openBlock = `() => {
    const block = { type: 'text', x: 40, y: 40, w: 200, h: 0, text: '', color: '#000000', size: 3,
      fill: false, fontSize: 16, fontFamily: 'sans-serif', rotation: 0, id: newShapeId() };
    shapes.push(block);
    selectedShape = block;
    startBlockEditing(block);
    calloutTextInput.value = 'hello';
    calloutTextInput.dispatchEvent(new Event('input'));
  }`;
  // Words typed but not yet confirmed go with their picture, as Done would
  // keep them - not as Cancel, which threw them away.
  r.typedThenOpen = await page.evaluate(async ({ makeFile, openBlock }) => {
    eval(openBlock)();
    await processImageFile(await eval(makeFile)(230, 90, 'mid-edit.png'));
    return (await dbGet(`doc:${pictures.earlier[0]}`)).shapes.map(s => s.text).filter(Boolean);
  }, { makeFile, openBlock });
  // A stroke drawn while the earlier picture decodes goes with the picture it
  // was drawn on.
  r.strokeDuringDecode = await page.evaluate(async () => {
    const real = decodeBlob;
    const marker = newShapeId();
    const left = pictures.current;
    decodeBlob = async blob => {
      shapes.push({ type: 'rect', x: 5, y: 5, w: 20, h: 20, rotation: 0, color: '#000000',
        size: 3, fill: false, id: marker });
      return real(blob);
    };
    try { await stepPicture(1); } finally { decodeBlob = real; }
    return (await dbGet(`doc:${left}`)).shapes.some(s => s.id === marker);
  });
  // A switch that does not happen leaves an editor alone, and says why.
  r.noSwitch = await page.evaluate(async openBlock => {
    eval(openBlock)();
    await jumpToPicture('gone');
    const result = { editorOpen: !!editingBlock, toast: document.getElementById('toast').textContent };
    finishBlockEditing(true);
    return result;
  }, openBlock);
  // An empty block open on a blank page is not a picture in hand: the switch
  // goes through and nothing is kept for the blank page.
  r.fromEmptyBlock = await page.evaluate(async openBlock => {
    await clearEverything();
    eval(openBlock)();
    calloutTextInput.value = '';
    calloutTextInput.dispatchEvent(new Event('input'));
    const wanted = pictures.earlier[0];
    const count = pictures.earlier.length;
    await stepPicture(1);
    return { switched: pictures.current === wanted, hasImage: !!img,
      nothingKept: pictures.earlier.length === count - 1 };
  }, openBlock);

  // ---- A thumbnail goes to the picture it shows, even behind a load ----
  r.jumpBehindLoad = await page.evaluate(async makeFile => {
    const target = pictures.earlier[1];
    const file = await eval(makeFile)(210, 90, 'queued.png');
    await Promise.all([processImageFile(file), jumpToPicture(target)]);
    return pictures.current === target;
  }, makeFile);

  // ---- The old keys move across once ----
  // Before every picture had keys of its own, the one in hand was 'doc' and
  // 'image' and the earlier ones an array under 'history'.
  await resetApp(page);
  await page.evaluate(async makeFile => {
    const file = await eval(makeFile)(444, 222, 'old.png');
    const earlierFile = await eval(makeFile)(111, 55, 'older.png');
    const doc = { shapes: [{ type: 'rect', x: 10, y: 10, w: 50, h: 40, rotation: 0, color: '#000000',
      size: 3, fill: false, id: 1 }], imgOffset: { x: 0, y: 0 }, canvasOverride: null,
      canvasW: 444, canvasH: 222, hasImage: true, fileName: 'old.png', nextShapeId: 2, savedAt: 1 };
    await dbPutAll([['pictures', null], ['doc', doc], ['image', file],
      ['history', [{ image: earlierFile, doc: { ...doc, fileName: 'older.png', shapes: [] }, thumb: null }]]]);
  }, makeFile);
  await page.reload();
  await page.waitForTimeout(1200);
  r.migrated = await page.evaluate(async () => ({
    size: img ? [img.naturalWidth, img.naturalHeight] : null,
    shapes: shapes.length,
    name: sourceFileName,
    earlier: await Promise.all(pictures.earlier.map(async id => (await dbGet(`doc:${id}`)).fileName)),
    oldKeysGone: !(await dbGet('doc')) && !(await dbGet('image')) && !(await dbGet('history')),
  }));

  // ---- The strip along the bottom, for a mouse ----
  // Each picture shown as it was left, drawing and all, sliding up when the
  // pointer nears the bottom of the canvas and going when it leaves.
  const desk = await open({ browser, viewport: { width: 1200, height: 800 } });
  const dp = desk.page;
  await seedPhoto(dp, { width: 400, height: 300, colour: '#ff0000', name: 'red.png' });
  await seedPhoto(dp, { width: 500, height: 300, colour: '#0000ff', name: 'blue.png' });
  await seedPhoto(dp, { width: 600, height: 300, colour: '#00ff00', name: 'green.png' });
  const strip = () => dp.evaluate(() => {
    const el = document.getElementById('filmstrip');
    const b = el.getBoundingClientRect();
    const c = document.querySelector('.canvas-container').getBoundingClientRect();
    return {
      open: el.classList.contains('open'),
      thumbs: [...el.querySelectorAll('button')].map(t => ({
        current: t.classList.contains('current'),
        loaded: !!t.querySelector('img')?.src,
        title: t.title,
      })),
      inside: b.left >= c.left && b.right <= c.right && b.bottom <= c.bottom + 1,
    };
  });
  const box = await dp.evaluate(() => {
    const c = document.querySelector('.canvas-container').getBoundingClientRect();
    return { x: c.x + c.width / 2, top: c.y, bottom: c.bottom };
  });
  await dp.mouse.move(box.x, box.top + 100);
  await dp.waitForTimeout(300);
  r.stripAway = await strip();
  await dp.mouse.move(box.x, box.bottom - 20);
  await dp.waitForTimeout(500);
  r.stripNear = await strip();
  // The third thumbnail is two pictures back: red.
  await dp.click('#filmstrip button:nth-child(3)');
  await dp.waitForTimeout(800);
  r.stripJump = await dp.evaluate(() => ({ size: [img.naturalWidth, img.naturalHeight], name: sourceFileName }));
  r.stripAfterJump = await strip();
  await dp.mouse.move(box.x, box.top + 100);
  await dp.waitForTimeout(500);
  r.stripLeft = await strip();
  r.deskErrors = realErrors(desk.errors);

  r.errors = realErrors(errors);
  finish(r, {
    'menuEmpty': ['Paste image', 'Open image…'],
    'menuFull': ['Paste image', 'Open image…', 'Previous image', 'Next image'],
    'green.size': [600, 300],
    'prev1.size': [500, 300],
    'prev1.pixel': 'rgb(0,0,255)',
    'prev1.shapes': ['ellipse'],
    'prev1.name': 'blue.png',
    'prev1.storedName': 'blue.png',
    // Undo belongs to the picture it was done on.
    'prev1.undo': 0,
    'prev2.size': [400, 300],
    'prev2.pixel': 'rgb(255,0,0)',
    'prev2.shapes': ['rect'],
    'prev3.size': [600, 300],
    'prev3.shapes': [],
    'next1.size': [400, 300],
    'next1.shapes': ['rect'],
    'reloaded.size': [400, 300],
    'reloaded.name': 'red.png',
    'afterReload.size': [500, 300],
    'limit': 10,
    'earlierAtLimit': n => n.length === 10 && n[0] === 'n12.png',
    'badAfter': s => same(s, r.badBefore),
    'badToast': 'Could not open that image',
    'badReloaded.size': s => same(s, r.badBefore.size),
    'failedOpen.opened': false,
    'failedOpen.name': n => n === r.failedOpen.before.name,
    'failedOpen.shapes': n => n === r.failedOpen.before.shapes,
    'failedOpen.undo': n => n === r.failedOpen.before.undo && n > 0,
    'failedOpen.toast': 'Could not save that image - storage may be full',
    'failedOpen.storedShapes': n => n === r.failedOpen.shapes,
    'failedOpen.storedName': n => n === r.failedOpen.name,
    'fullStorage.opened': true,
    'fullStorage.name': 'fits.png',
    'fullStorage.earlier': 2,
    'fullStorage.keptReplaced': isTrue,
    'fullStorage.toast': t => /^Storage is full - dropped the \d+ oldest earlier images$/.test(t),
    'otherFailure.opened': false,
    'otherFailure.after': n => n === r.otherFailure.before,
    'failedSwitch.name': n => n === r.failedSwitch.before.name,
    'failedSwitch.index': i => i === r.failedSwitch.before.index,
    'failedSwitch.stored': i => i === r.failedSwitch.before.index,
    'failedSwitch.toast': 'Could not switch image',
    'unreadable.current': isTrue,
    'unreadable.hasImage': false,
    'unreadable.toast': 'That picture could not be read - its drawing is shown',
    'unreadable.movedOn': isTrue,
    'unreadable.stillListed': isTrue,
    'unreadable.fileKept': isTrue,
    'unreadable.canvasKept': isTrue,
    'unreadable.markKept': isTrue,
    'unreadable.storedMarkKept': isTrue,
    'unreadable.clearOffered': isTrue,
    'unreadableStore.blank': isTrue,
    'unreadableStore.docUntouched': isTrue,
    'unreadableStore.oneStepBack': isTrue,
    'unreadableStore.pageIsItsOwn': isTrue,
    'unreadableStore.survivesClear': isTrue,
    'missingDoc.hasImage': isTrue,
    'missingDoc.shapes': 0,
    'clearThenUndo.stepsBefore': n => n > 0,
    'clearThenUndo.shapes': 0,
    'clearThenUndo.undo': 0,
    'clearThenUndo.current': null,
    'overlap.stored': s => same(s, r.overlap.shown),
    'overlap.storedName': n => n === r.overlap.name,
    'clearDuringLoad.shown': false,
    'clearDuringLoad.current': null,
    'typedThenOpen': ['hello'],
    'strokeDuringDecode': isTrue,
    'noSwitch.editorOpen': isTrue,
    'noSwitch.toast': 'That image is no longer kept',
    'fromEmptyBlock.switched': isTrue,
    'fromEmptyBlock.hasImage': isTrue,
    'fromEmptyBlock.nothingKept': isTrue,
    'jumpBehindLoad': isTrue,
    'migrated.size': [444, 222],
    'migrated.shapes': 1,
    'migrated.name': 'old.png',
    'migrated.earlier': ['older.png'],
    'migrated.oldKeysGone': isTrue,
    'stripAway.open': false,
    'stripNear.open': true,
    'stripNear.inside': isTrue,
    'stripNear.thumbs': [
      { current: true, loaded: true, title: 'This image' },
      { current: false, loaded: true, title: '1 back' },
      { current: false, loaded: true, title: '2 back' },
    ],
    'stripJump.size': [400, 300],
    'stripJump.name': 'red.png',
    'stripAfterJump.open': true,
    'stripAfterJump.thumbs.0.current': true,
    'stripLeft.open': false,
    'deskErrors': [],
  });
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
