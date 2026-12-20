const { open, seedPhoto, realErrors } = require('./harness');
const { finish, isTrue } = require('./expect');

// Opening a picture used to throw the last one away. Each one opened now puts
// the one it replaces, drawing and all, on a short list that the menu steps
// through - round, so stepping on long enough comes back to where it started.
(async () => {
  const { browser, page, errors } = await open({ device: 'iPhone 13', settle: 400 });

  const r = {};
  const state = () => page.evaluate(() => {
    const d = ctx.getImageData(5, 5, 1, 1).data;
    return {
      size: img ? [img.naturalWidth, img.naturalHeight] : null,
      pixel: `rgb(${d[0]},${d[1]},${d[2]})`,
      shapes: shapes.map(s => s.type),
      name: sourceFileName,
      undo: undoStack.length,
    };
  });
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

  r.menuEmpty = await menu();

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

  // The list stops growing at its limit, keeping the newest.
  for (let i = 0; i < 14; i++) {
    await seedPhoto(page, { width: 100 + i, height: 100, name: `n${i}.png`, settle: 250 });
  }
  r.history = await page.evaluate(async () => {
    const h = await dbGet('history');
    return { length: h.length, newest: h[0].doc.fileName, limit: HISTORY_LIMIT };
  });

  // ---- A file that will not decode changes nothing ----
  // It used to be stored, and pushed the picture in hand onto the list, before
  // anyone knew it could be shown: a TIFF in Chrome did nothing on screen and
  // was the picture a reload brought back.
  r.badBefore = await page.evaluate(async () => ({ size: [img.naturalWidth, img.naturalHeight],
    history: (await dbGet('history')).map(e => e.doc.fileName) }));
  await page.evaluate(() => processImageFile(new File(['not a picture'], 'scan.tif', { type: 'image/tiff' })));
  await page.waitForTimeout(700);
  r.badAfter = await page.evaluate(async () => ({ size: [img.naturalWidth, img.naturalHeight],
    history: (await dbGet('history')).map(e => e.doc.fileName),
    toast: document.getElementById('toast').textContent }));
  await page.waitForTimeout(1000);
  await page.reload();
  await page.waitForTimeout(1200);
  r.badReloaded = await page.evaluate(() => img ? [img.naturalWidth, img.naturalHeight] : null);

  // ---- A switch that fails part way leaves everything where it was ----
  // The list, the picture and the drawing are one write. As three, the list
  // could lose the entry being switched to while the picture never landed.
  r.failBefore = await page.evaluate(async () => (await dbGet('history')).map(e => e.doc.fileName));
  r.failSwitch = await page.evaluate(async () => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'image') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return put.call(this, value, key);
    };
    try { await cycleHistory(1); } finally { IDBObjectStore.prototype.put = put; }
    return {
      history: (await dbGet('history')).map(e => e.doc.fileName),
      size: img ? [img.naturalWidth, img.naturalHeight] : null,
      restoring,
    };
  });

  // ---- A load whose write fails does not go on screen ----
  // Shown anyway, the next save wrote the new picture's empty drawing over the
  // old one's, which was in the same failed write: the old drawing was lost.
  r.quotaBefore = await page.evaluate(() => {
    // An undo step to lose: the picture never left, so its steps must not.
    recordUndo(() => shapes.push({ type: 'ellipse', x: 20, y: 20, w: 30, h: 30, rotation: 0,
      color: '#000000', size: 3, fill: false, id: newShapeId() }));
    return { size: [img.naturalWidth, img.naturalHeight], shapes: shapes.length, undo: undoStack.length };
  });
  r.quotaLoad = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 321; c.height = 123;
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'image') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return put.call(this, value, key);
    };
    let opened;
    try { opened = await processImageFile(new File([blob], 'big.png', { type: 'image/png' })); }
    finally { IDBObjectStore.prototype.put = put; }
    return { opened, size: [img.naturalWidth, img.naturalHeight], shapes: shapes.length,
      undo: undoStack.length, toast: document.getElementById('toast').textContent };
  });

  // After that failure saving still works, and what is stored is what is shown.
  r.quotaThenSave = await page.evaluate(async () => {
    shapes.push({ type: 'rect', x: 10, y: 10, w: 40, h: 30, rotation: 0, color: '#000000',
      size: 3, fill: false, id: newShapeId() });
    await saveSession();
    const doc = await dbGet('doc');
    return { restoring, storedShapes: doc.shapes.length, shownShapes: shapes.length,
      storedName: doc.fileName, shownName: sourceFileName };
  });

  // ---- An earlier picture that will not decode changes nothing ----
  // Decoded before anything is written, so the switch is refused whole rather
  // than leaving a blank page with the picture only in the store.
  r.brokenEntry = await page.evaluate(async () => {
    const history = await dbGet('history');
    history[0] = { ...history[0], image: new Blob(['not a picture'], { type: 'image/png' }) };
    await dbPut('history', history);
    const before = { names: history.map(e => e.doc.fileName), shown: sourceFileName };
    await cycleHistory(1);
    const after = await dbGet('history');
    return { before, names: after.map(e => e.doc.fileName), shown: sourceFileName,
      storedName: (await dbGet('doc')).fileName, toast: document.getElementById('toast').textContent };
  });

  // ---- A thumbnail goes to the picture it shows, even behind a load ----
  // The strip names its entry; a count taken when it was drawn was moved one
  // along by a load queued ahead of the click.
  r.jumpBehindLoad = await page.evaluate(async () => {
    const history = await dbGet('history');
    const target = history[2];
    const c = document.createElement('canvas'); c.width = 210; c.height = 90;
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    await Promise.all([
      processImageFile(new File([blob], 'queued.png', { type: 'image/png' })),
      cycleHistory(1, target.doc.savedAt),
    ]);
    return { wanted: target.doc.fileName, shown: sourceFileName };
  });
  // An empty text block open on a blank page is not a picture in hand: putting
  // it down empties the page, and the switch must still go through.
  r.switchFromEmptyBlock = await page.evaluate(async () => {
    await clearEverything();
    const block = { type: 'text', x: 40, y: 40, w: 200, h: 0, text: '', color: '#000000', size: 3,
      fill: false, fontSize: 16, fontFamily: 'sans-serif', rotation: 0, id: newShapeId() };
    shapes.push(block);
    selectedShape = block;
    startBlockEditing(block);
    const wanted = (await dbGet('history'))[0].doc.fileName;
    await cycleHistory(1);
    return { wanted, shown: sourceFileName, hasImage: !!img, toast: document.getElementById('toast').textContent };
  });

  // Words typed but not yet confirmed go on the list with their picture. They
  // were put down by Cancel before the capture, and a paste mid-edit lost them.
  const openBlock = () => {
    const block = { type: 'text', x: 40, y: 40, w: 200, h: 0, text: '', color: '#000000', size: 3,
      fill: false, fontSize: 16, fontFamily: 'sans-serif', rotation: 0, id: newShapeId() };
    shapes.push(block);
    selectedShape = block;
    startBlockEditing(block);
    calloutTextInput.value = 'hello';
    calloutTextInput.dispatchEvent(new Event('input'));
  };
  r.typedThenLoad = await page.evaluate(async open => {
    eval(`(${open})`)();
    const c = document.createElement('canvas'); c.width = 230; c.height = 90;
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    await processImageFile(new File([blob], 'mid-edit.png', { type: 'image/png' }));
    return (await dbGet('history'))[0].doc.shapes.map(s => s.text).filter(Boolean);
  }, openBlock.toString());
  // A stroke drawn while the earlier picture decodes goes with the picture it
  // was drawn on.
  r.strokeDuringDecode = await page.evaluate(async () => {
    const real = decodeBlob;
    const marker = newShapeId();
    decodeBlob = async blob => {
      shapes.push({ type: 'rect', x: 5, y: 5, w: 20, h: 20, rotation: 0, color: '#000000',
        size: 3, fill: false, id: marker });
      return real(blob);
    };
    const was = sourceFileName;
    try { await cycleHistory(1); } finally { decodeBlob = real; }
    const left = (await dbGet('history')).find(e => e.doc.fileName === was);
    return { kept: !!left && left.doc.shapes.some(s => s.id === marker) };
  });
  // A switch that does not happen leaves an editor alone.
  r.editorAfterNoSwitch = await page.evaluate(async open => {
    eval(`(${open})`)();
    await cycleHistory(1, -1);
    const stillOpen = !!editingBlock;
    finishBlockEditing(true);
    return stillOpen;
  }, openBlock.toString());

  // One pushed off the end since the strip was drawn says so, not nothing.
  r.jumpGone = await page.evaluate(async () => {
    await cycleHistory(1, -1);
    return document.getElementById('toast').textContent;
  });

  // ---- Picture changes run one at a time ----
  // Started together, each used to store its file and then find the other had
  // put a different picture on screen. Whatever order they finish in, what is
  // stored must be what is shown.
  const seedBlob = (w, h) => `(async () => { const c = document.createElement('canvas'); c.width = ${w}; c.height = ${h};
    return new Promise(res => c.toBlob(res, 'image/png')); })()`;
  r.overlap = await page.evaluate(async src => {
    const blob = await eval(src);
    await Promise.all([
      processImageFile(new File([blob], 'first.png', { type: 'image/png' })),
      processImageFile(new File(['not a picture'], 'second.tif', { type: 'image/tiff' })),
      cycleHistory(1),
    ]);
    const stored = await dbGet('image');
    const bitmap = await createImageBitmap(stored);
    return { shown: [img.naturalWidth, img.naturalHeight], stored: [bitmap.width, bitmap.height],
      storedName: (await dbGet('doc')).fileName, shownName: sourceFileName };
  }, seedBlob(222, 111));
  // Clear pressed while a picture is still loading clears it, not the one before.
  r.clearDuringLoad = await page.evaluate(async src => {
    const blob = await eval(src);
    await Promise.all([
      processImageFile(new File([blob], 'late.png', { type: 'image/png' })),
      clearEverything(),
    ]);
    return { shown: !!img, stored: !!(await dbGet('image')) };
  }, seedBlob(333, 111));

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
    'badAfter.size': s => JSON.stringify(s) === JSON.stringify(r.badBefore.size),
    'badAfter.history': h => JSON.stringify(h) === JSON.stringify(r.badBefore.history),
    'badAfter.toast': 'Could not open that image',
    'badReloaded': s => JSON.stringify(s) === JSON.stringify(r.badBefore.size),
    'failSwitch.history': h => JSON.stringify(h) === JSON.stringify(r.failBefore),
    'failSwitch.size': s => JSON.stringify(s) === JSON.stringify(r.badBefore.size),
    'failSwitch.restoring': false,
    'quotaLoad.opened': false,
    'quotaLoad.size': s => JSON.stringify(s) === JSON.stringify(r.quotaBefore.size),
    'quotaLoad.shapes': n => n === r.quotaBefore.shapes,
    'quotaLoad.toast': 'Could not save that image - storage may be full',
    'quotaThenSave.restoring': false,
    'quotaThenSave.storedShapes': n => n === r.quotaThenSave.shownShapes,
    'quotaThenSave.storedName': n => n === r.quotaThenSave.shownName,
    'brokenEntry.names': n => JSON.stringify(n) === JSON.stringify(r.brokenEntry.before.names),
    'brokenEntry.shown': n => n === r.brokenEntry.before.shown,
    'brokenEntry.storedName': n => n === r.brokenEntry.before.shown,
    'brokenEntry.toast': 'Could not switch image',
    'jumpBehindLoad.shown': n => n === r.jumpBehindLoad.wanted,
    'quotaLoad.undo': n => n === r.quotaBefore.undo && n > 0,
    'jumpGone': 'That image is no longer kept',
    'switchFromEmptyBlock.shown': n => n === r.switchFromEmptyBlock.wanted,
    'switchFromEmptyBlock.hasImage': isTrue,
    'switchFromEmptyBlock.toast': 'Previous image',
    'typedThenLoad': ['hello'],
    'strokeDuringDecode.kept': isTrue,
    'editorAfterNoSwitch': isTrue,
    'overlap.stored': s => JSON.stringify(s) === JSON.stringify(r.overlap.shown),
    'overlap.storedName': n => n === r.overlap.shownName,
    'clearDuringLoad.shown': false,
    'clearDuringLoad.stored': false,
    'stripAway.open': false,
    'stripNear.open': true,
    'stripNear.inside': isTrue,
    'stripNear.thumbs': [{ current: true, loaded: true }, { current: false, loaded: true }, { current: false, loaded: true }],
    'stripJump.size': [400, 300],
    'stripJump.name': 'red.png',
    'stripAfterJump.open': true,
    'stripAfterJump.thumbs.0.current': true,
    'stripLeft.open': false,
    'deskErrors': [],
    'menuEmpty': ['Paste image', 'Open image…'],
    'menuFull': ['Paste image', 'Open image…', 'Previous image', 'Next image'],
    'green.size': [600, 300],
    'prev1.size': [500, 300],
    'prev1.pixel': 'rgb(0,0,255)',
    'prev1.shapes': ['ellipse'],
    'prev1.name': 'blue.png',
    // Undo belongs to the picture it was done on.
    'prev1.undo': 0,
    'prev2.size': [400, 300],
    'prev2.pixel': 'rgb(255,0,0)',
    'prev2.shapes': ['rect'],
    'prev3.size': [600, 300],
    'prev3.pixel': 'rgb(0,255,0)',
    'prev3.shapes': [],
    'next1.size': [400, 300],
    'next1.shapes': ['rect'],
    'reloaded.size': [400, 300],
    'reloaded.name': 'red.png',
    'afterReload.size': [500, 300],
    'history.length': 10,
    'history.limit': 10,
    'history.newest': 'n12.png',
  });
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
