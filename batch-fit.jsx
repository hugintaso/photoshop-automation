/* Photoshop ExtendScript. Geometry stays separate from file operations for testing. */
function fitDimensions(w, h, size) {
    if (!isFinite(w) || !isFinite(h) || !isFinite(size) || w <= 0 || h <= 0 || size < 1 || size % 1 !== 0) {
        throw new Error('Invalid image or canvas size.');
    }
    var scale = Math.min(size / w, size / h, 1);
    return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}
function imageInputs(files) {
    var result = [];
    for (var i = 0; i < files.length; i++) {
        if (files[i] instanceof File && /\.(png|jpe?g)$/i.test(files[i].name)) result.push(files[i]);
    }
    return result;
}
function stageDocument(file, output, size) {
    var doc = null, staged = null;
    try {
        doc = app.open(file);
        staged = doc.duplicate();
        doc.close(SaveOptions.DONOTSAVECHANGES);
        doc = null;
        if (staged.mode !== DocumentMode.RGB) staged.changeMode(ChangeMode.RGB);
        staged.bitsPerChannel = BitsPerChannelType.EIGHT;
        if (staged.layers.length === 1 && staged.layers[0].isBackgroundLayer) staged.layers[0].isBackgroundLayer = false;
        var w = staged.width.as('px'), h = staged.height.as('px');
        var fit = fitDimensions(w, h, size);
        if (fit.width !== w || fit.height !== h) {
            staged.resizeImage(UnitValue(fit.width, 'px'), UnitValue(fit.height, 'px'), null, ResampleMethod.BICUBICSHARPER);
        }
        staged.resizeCanvas(UnitValue(size, 'px'), UnitValue(size, 'px'), AnchorPosition.MIDDLECENTER);
        if (output.exists) throw new Error('Output already exists.');
        staged.saveAs(output, new PNGSaveOptions(), true, Extension.LOWERCASE);
    } finally {
        try {
            if (staged) staged.close(SaveOptions.DONOTSAVECHANGES);
        } finally {
            if (doc) doc.close(SaveOptions.DONOTSAVECHANGES);
        }
    }
}
function runBatchFit() {
    if (app.documents.length) { alert('開いている画像をすべて閉じてから実行してください。'); return; }
    var input = Folder.selectDialog('PNG・JPEGの素材フォルダーを選択');
    if (!input) return;
    var files = imageInputs(input.getFiles());
    if (!files.length) { alert('PNG・JPEGが見つかりませんでした。'); return; }
    files.sort(function (a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
    var parent = Folder.selectDialog('出力フォルダーを作る場所を選択');
    if (!parent) return;
    var raw = prompt('正方形キャンバスの一辺（px）', '');
    if (raw === null) return;
    var size = Number(raw);
    if (!isFinite(size) || size < 1 || size > 30000 || size % 1 !== 0) {
        alert('一辺の長さを正の整数で指定してください。'); return;
    }
    var output = new Folder(parent.fsName + '/photoshop-fit-' + (new Date()).getTime());
    if (output.exists || !output.create()) { alert('新しい出力フォルダーを作れませんでした。'); return; }
    var original = app.displayDialogs;
    var done = 0;
    try {
        app.displayDialogs = DialogModes.NO;
        for (var i = 0; i < files.length; i++) {
            var base = files[i].name.replace(/\.(png|jpe?g)$/i, '');
            stageDocument(files[i], new File(output.fsName + '/' + (i + 1) + '-' + base + '.png'), size);
            done++;
        }
        alert(done + '件を書き出しました。\n' + output.fsName);
    } catch (err) {
        alert('途中で停止しました。完了：' + done + ' / ' + files.length + '件\n' + err + '\n' + output.fsName);
    } finally {
        app.displayDialogs = original;
    }
}
if (typeof app !== 'undefined' && typeof Folder !== 'undefined') runBatchFit();
